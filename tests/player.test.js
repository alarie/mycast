import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

class FakeAudio extends EventTarget {
  paused = true;
  currentTime = 0;
  play() {
    this.paused = false;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
  emit(name) {
    this.dispatchEvent(new Event(name));
  }
}

const list = ['a', 'b', 'c'].map((id) => ({ id, title: id, audioUrl: `https://x/${id}.mp3` }));
let player;

beforeEach(async () => {
  const store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  });
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('navigator', { onLine: true });
  const { Player } = await import('../src/lib/player.svelte.js');
  player = new Player(new FakeAudio());
  player.setArticles(list);
});

test('plays ticked articles one after the other, in tick order', () => {
  player.toggle('c');
  player.toggle('a');
  player.play();
  expect(player.audio.src).toBe('https://x/c.mp3');

  player.audio.emit('ended');
  expect(player.audio.src).toBe('https://x/a.mp3');
  expect(player.playing).toBe(true);

  player.audio.emit('ended');
  expect(player.started).toBe(false);
  expect(player.queue).toEqual([]);
  expect(player.heard).toEqual(['a', 'c']);
});

test('unticking the playing article moves on without marking it heard', () => {
  player.toggle('a');
  player.toggle('b');
  player.play();
  player.toggle('a');
  expect(player.audio.src).toBe('https://x/b.mp3');
  expect(player.heard).toEqual([]);
});

test('skips one broken recording but keeps the queue after a second failure', () => {
  for (const { id } of list) player.toggle(id);
  player.play();
  player.audio.emit('error');
  expect(player.current.id).toBe('b');
  player.audio.emit('error');
  expect(player.queue).toEqual(['b', 'c']);
  expect(player.playing).toBe(false);
});

test('keeps the queue when offline', () => {
  navigator.onLine = false;
  player.toggle('a');
  player.toggle('b');
  player.play();
  player.audio.emit('error');
  expect(player.queue).toEqual(['a', 'b']);
});

test('a refresh drops vanished articles but not the one playing', () => {
  player.toggle('a');
  player.toggle('b');
  player.play();
  player.setArticles([list[2]]);
  expect(player.queue).toEqual(['a']);
  expect(player.current.id).toBe('a');
});

test('looks up audio when ticked and leaves out articles without any', async () => {
  const answers = { a: { audioUrl: 'https://x/a.mp3' }, b: { audioUrl: null }, c: { audioUrl: 'https://x/c.mp3' } };
  player.findAudio = vi.fn(async (id) => answers[id]);
  player.setArticles(['a', 'b', 'c'].map((id) => ({ id, title: id, audioUrl: null })));
  for (const id of ['b', 'a', 'c']) player.toggle(id);
  player.play(); // pressed before anything is found
  expect(player.playing).toBe(false);
  await vi.waitFor(() => expect(player.audio.src).toBe('https://x/a.mp3'));
  expect(player.queue).toEqual(['a', 'c']);
  player.audio.emit('ended'); // must continue at once: already looked up
  expect(player.audio.src).toBe('https://x/c.mp3');
  expect(player.findAudio).toHaveBeenCalledTimes(3);
});

test('a failed lookup keeps the article ticked and play tries again', async () => {
  player.findAudio = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ audioUrl: 'https://x/a.mp3' });
  player.setArticles([{ id: 'a', title: 'a', audioUrl: null }]);
  player.toggle('a');
  player.play();
  await vi.waitFor(() => expect(player.message).toMatch(/could not be found/));
  expect(player.queue).toEqual(['a']);
  player.play();
  await vi.waitFor(() => expect(player.playing).toBe(true));
});

describe('waiting list', () => {
  const minutes = (n) => vi.setSystemTime(Date.now() + n * 60 * 1000);
  const waitingIds = () => player.waiting.map(({ id }) => id);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    player.findAudio = vi.fn(async (id) => ({ audioUrl: id === 'b' ? null : `https://x/${id}.mp3` }));
    player.setArticles(['a', 'b', 'c'].map((id) => ({ id, title: id, audioUrl: null })));
    for (const id of ['b', 'a', 'c']) player.toggle(id);
    await vi.waitFor(() => expect(waitingIds()).toEqual(['b']));
    player.findAudio.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  test('asks every five minutes and adds the article to the end once it has audio', async () => {
    player.play();
    minutes(4);
    await player.checkWaiting();
    expect(player.findAudio).not.toHaveBeenCalled();

    minutes(1);
    await player.checkWaiting();
    await player.checkWaiting(); // not due again
    expect(player.findAudio).toHaveBeenCalledTimes(1);
    expect(waitingIds()).toEqual(['b']);

    player.findAudio.mockResolvedValue({ audioUrl: 'https://x/b.mp3' });
    minutes(5);
    await player.checkWaiting();
    expect(waitingIds()).toEqual([]);
    expect(player.queue).toEqual(['a', 'c', 'b']);
    expect(player.audio.src).toBe('https://x/a.mp3'); // not interrupted
  });

  test('gives up after an hour, but asks one last time', async () => {
    minutes(55);
    await player.checkWaiting();
    expect(waitingIds()).toEqual(['b']);
    minutes(5);
    await player.checkWaiting();
    expect(player.findAudio).toHaveBeenCalledTimes(2);
    expect(waitingIds()).toEqual([]);
    expect(player.queue).toEqual(['a', 'c']);
  });

  test('keeps waiting while offline', async () => {
    player.findAudio.mockRejectedValue(new Error('offline'));
    minutes(90);
    await player.checkWaiting();
    expect(waitingIds()).toEqual(['b']);
  });

  test('tapping a waiting article takes it off the list', () => {
    player.toggle('b');
    expect(waitingIds()).toEqual([]);
    expect(player.queue).toEqual(['a', 'c']);
  });
});
