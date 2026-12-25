import { load, save } from './storage.js';

const SPEEDS = [1, 1.25, 1.5, 1.75, 2];
const HEARD_LIMIT = 500;
const WAIT_CHECK_MS = 5 * 60 * 1000;
const WAIT_LIMIT_MS = 60 * 60 * 1000;
const ANNOUNCE_MS = 4500;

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
  waiting = $state(load('waiting', [])); // { id, since, checked }: ticked, but no audio yet
  announcing = $state([]); // ids that just moved to the waiting list; their row shows a note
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
    this.#setWaiting(this.waiting.filter(({ id }) => known.has(id)));
    for (const id of this.queue) this.#lookUp(id);
    this.checkWaiting();
  }

  toggle(id) {
    this.message = '';
    if (id === this.queue[0] && this.started) this.next();
    else if (this.queue.includes(id)) this.#setQueue(this.queue.filter((queued) => queued !== id));
    else if (this.waiting.some((entry) => entry.id === id)) {
      this.#setWaiting(this.waiting.filter((entry) => entry.id !== id));
    } else {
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

  // Asks for an article's recording and stores it. Returns true or false for
  // found or not, and undefined if there was no answer or one is under way.
  async #findFor(id) {
    if (this.#articles.get(id)?.audioUrl) return true;
    if (this.#lookups.has(id)) return undefined;
    this.#lookups.add(id);
    try {
      const found = await this.findAudio(id);
      // Read again: a refresh may have replaced the article in the meantime.
      const article = this.#articles.get(id);
      if (article && found.audioUrl) Object.assign(article, found);
      return Boolean(found.audioUrl);
    } catch {
      return undefined;
    } finally {
      this.#lookups.delete(id);
    }
  }

  // Prepares a ticked article, or moves it to the waiting list.
  async #lookUp(id) {
    const article = this.#articles.get(id);
    if (!article || article.audioUrl || this.#lookups.has(id)) return;
    const found = await this.#findFor(id);
    if (!this.queue.includes(id)) return;

    const playNow = this.#playWhenFound && id === this.queue[0];
    if (found === false) {
      this.message = '';
      if (playNow) this.#advance(true);
      else this.#setQueue(this.queue.filter((queued) => queued !== id));
      const now = Date.now();
      this.#setWaiting([...this.waiting, { id, since: now, checked: now }]);
      this.announcing = [...this.announcing, id];
      setTimeout(() => {
        this.announcing = this.announcing.filter((announced) => announced !== id);
      }, ANNOUNCE_MS);
    } else if (playNow && found) {
      this.play();
    } else if (playNow) {
      // Stays ticked; pressing play tries again.
      this.#playWhenFound = false;
      this.message = 'Audio could not be found. Check your connection and press play again.';
    }
  }

  // Call often: only articles that are due are asked for. Works with stored
  // times because iOS stops timers while the app is in the background.
  async checkWaiting() {
    const due = this.waiting.filter(({ checked }) => Date.now() - checked >= WAIT_CHECK_MS);
    await Promise.all(due.map((entry) => this.#checkAgain(entry)));
  }

  async #checkAgain({ id, since }) {
    const title = this.#articles.get(id)?.title;
    if (!title) return; // list not loaded yet
    const found = await this.#findFor(id);
    // No answer: try again next time. Or it was taken off the list meanwhile.
    if (found === undefined || !this.waiting.some((entry) => entry.id === id)) return;

    const others = this.waiting.filter((entry) => entry.id !== id);
    if (found) {
      this.#setWaiting(others);
      this.#setQueue([...this.queue, id]);
      this.message = `“${title}” now has audio and was added to the end.`;
    } else if (Date.now() - since >= WAIT_LIMIT_MS) {
      this.#setWaiting(others);
      this.message = `“${title}” still has no audio and was taken off the waiting list.`;
    } else {
      this.#setWaiting(
        this.waiting.map((entry) => (entry.id === id ? { ...entry, checked: Date.now() } : entry)),
      );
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

  #setWaiting(entries) {
    this.waiting = entries;
    save('waiting', entries);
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
