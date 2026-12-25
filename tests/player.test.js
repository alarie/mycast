import { beforeEach, expect, test, vi } from 'vitest';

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
