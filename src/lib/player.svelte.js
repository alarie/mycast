import { load, save } from './storage.js';

const SPEEDS = [1, 1.25, 1.5, 1.75, 2];
const HEARD_LIMIT = 500;

// Asks the server for an article's recording.
async function askServer(id) {
  const response = await fetch(`${import.meta.env.BASE_URL}api/audio?id=${encodeURIComponent(id)}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

// The ticked articles ARE the queue: `queue` holds their ids in tick order and
// queue[0] is the one playing. Finishing or skipping an article unticks it.
export class Player {
  queue = $state(load('queue', []));
  heard = $state(load('heard', []));
  speed = $state(load('speed', 1));
  playing = $state(false);
  started = $state(false); // true once the queue is running, also while paused
  time = $state(0);
  duration = $state(0);
  message = $state('');

  #articles = $state.raw(new Map());
  #loadedId = null;
  #failures = 0;
  #lookups = new Set();
  #playWhenFound = false;

  current = $derived(this.#articles.get(this.queue[0]) ?? null);

  constructor(audio, findAudio = askServer) {
    this.findAudio = findAudio;
    // One audio element for the whole session: iOS only lets an element play
    // the next article on a locked phone if a tap started that same element.
    this.audio = audio;
    audio.preload = 'auto';
    audio.addEventListener('play', () => (this.playing = true));
    audio.addEventListener('playing', () => (this.#failures = 0));
    audio.addEventListener('pause', () => (this.playing = false));
    audio.addEventListener('timeupdate', () => (this.time = audio.currentTime));
    audio.addEventListener('durationchange', () => {
      this.duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    });
    audio.addEventListener('ended', () => this.#finish());
    audio.addEventListener('error', () => this.#fail());
    this.#connectLockScreen();
  }

  // Called with each fresh list. Ticked articles that are gone get dropped.
  setArticles(list) {
    const known = new Map(list.map((article) => [article.id, article]));
    // The article being played may have aged out of the list; let it finish.
    if (this.started && this.current) known.set(this.current.id, this.current);
    this.#articles = known;
    this.#setQueue(this.queue.filter((id) => known.has(id)));
    for (const id of this.queue) this.#lookUp(id);
  }

  toggle(id) {
    this.message = '';
    if (id === this.queue[0] && this.started) this.next();
    else if (this.queue.includes(id)) this.#setQueue(this.queue.filter((queued) => queued !== id));
    else {
      this.#setQueue([...this.queue, id]);
      // Now rather than at play time: iOS only continues on a locked phone if
      // the next address is known the moment an article ends.
      this.#lookUp(id);
    }
  }

  clear() {
    this.#setQueue([]);
    this.#stop();
  }

  play() {
    const article = this.current;
    if (!article) return;
    this.message = '';
    this.started = true;
    if (!article.audioUrl) {
      this.#playWhenFound = true;
      this.message = 'Finding audio…';
      this.#lookUp(article.id);
      return;
    }
    this.#playWhenFound = false;
    if (this.#loadedId !== article.id) {
      this.#loadedId = article.id;
      this.time = 0;
      this.duration = article.duration ?? 0;
      this.audio.src = article.audioUrl;
      this.audio.defaultPlaybackRate = this.speed;
      this.#describe(article);
    }
    this.audio.playbackRate = this.speed;
    // A failed load is reported by the 'error' event; a blocked or superseded
    // play() needs no message because the play button is still there.
    this.audio.play()?.catch(() => {
      this.playing = !this.audio.paused;
    });
  }

  pause() {
    this.#playWhenFound = false;
    this.audio.pause();
  }

  next() {
    this.#advance(this.playing);
  }

  restart() {
    this.seek(0);
  }

  seek(seconds) {
    const end = this.duration || Infinity;
    this.audio.currentTime = Math.min(Math.max(0, seconds), end);
    this.time = this.audio.currentTime;
  }

  skip(seconds) {
    this.seek(this.audio.currentTime + seconds);
  }

  cycleSpeed() {
    this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length];
    this.audio.defaultPlaybackRate = this.speed;
    this.audio.playbackRate = this.speed;
    save('speed', this.speed);
  }

  // Fills in the recording of a ticked article, or unticks it if it has none.
  async #lookUp(id) {
    const article = this.#articles.get(id);
    if (!article || article.audioUrl || this.#lookups.has(id)) return;
    this.#lookups.add(id);
    let found;
    try {
      found = await this.findAudio(id);
    } catch {
      // Stays ticked; pressing play tries again.
    }
    this.#lookups.delete(id);

    // A refresh may have replaced the article in the meantime.
    const latest = this.#articles.get(id);
    if (latest && found?.audioUrl) Object.assign(latest, found);
    if (latest && found && !found.audioUrl) latest.noAudio = true;

    const waiting = this.#playWhenFound && id === this.queue[0];
    if (!this.queue.includes(id)) return;
    if (found && !found.audioUrl) {
      if (waiting) this.#advance(true);
      else this.#setQueue(this.queue.filter((queued) => queued !== id));
      this.message = `“${article.title}” has no audio.`;
    } else if (waiting && found) {
      this.play();
    } else if (waiting) {
      this.#playWhenFound = false;
      this.message = 'Audio could not be found. Check your connection and press play again.';
    }
  }

  #finish() {
    const id = this.queue[0];
    if (id) {
      this.heard = [id, ...this.heard.filter((heardId) => heardId !== id)].slice(0, HEARD_LIMIT);
      save('heard', this.heard);
    }
    this.#advance(true);
  }

  #advance(keepPlaying) {
    this.#setQueue(this.queue.slice(1));
    if (!this.queue.length) this.#stop();
    // Must stay synchronous with the 'ended' event for iOS (see constructor).
    else if (keepPlaying) this.play();
    else {
      this.audio.pause();
      this.time = 0;
      this.duration = this.current?.duration ?? 0;
    }
  }

  // Skips one broken recording, but stops at the second in a row: that is more
  // likely a lost connection, and skipping on would empty the whole queue.
  #fail() {
    if (!this.started) return;
    const title = this.current?.title ?? '';
    this.#loadedId = null;
    this.#failures += 1;
    if (navigator.onLine && this.#failures < 2 && this.queue.length > 1) {
      this.#advance(true);
      this.message = `Skipped “${title}”: its audio could not be loaded.`;
    } else {
      this.playing = false;
      this.message = 'Audio could not be loaded. Check your connection and press play again.';
    }
  }

  #stop() {
    this.#playWhenFound = false;
    this.audio.pause();
    this.#loadedId = null;
    this.started = false;
    this.time = 0;
    this.duration = 0;
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  }

  #setQueue(ids) {
    this.queue = ids;
    save('queue', ids);
  }

  #describe(article) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: article.title,
      artist: article.source,
      album: 'mycast',
      artwork: [
        { src: article.image ?? `${import.meta.env.BASE_URL}icon-512.png` },
      ],
    });
  }

  #connectLockScreen() {
    if (!('mediaSession' in navigator)) return;
    const actions = {
      play: () => this.play(),
      pause: () => this.pause(),
      nexttrack: () => this.next(),
      previoustrack: () => this.restart(),
      seekto: ({ seekTime }) => this.seek(seekTime),
    };
    for (const [action, handler] of Object.entries(actions)) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Action not supported by this browser.
      }
    }
  }
}

export const player = new Player(new Audio());
