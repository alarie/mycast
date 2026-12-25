import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp } from '../server/app.mjs';
import { News } from '../server/news.mjs';

const page = (n) => `https://news.example/politik/${n}.html`;
const pages = { [page(1)]: '<audio src="/1.mp3"></audio>', [page(2)]: '<p>text</p>' };
let now, feedDown, load, news, server, base;

beforeEach(async () => {
  now = Date.parse('2026-12-25T12:00:00Z');
  feedDown = false;
  load = vi.fn(async (url) => {
    if (url !== 'feed') return pages[url];
    if (feedDown) throw new Error('down');
    const items = [1, 2].map(
      (n) => `<item><title>Titel ${n}</title><link>${page(n)}</link><pubDate>2026-12-25T1${n}:00:00Z</pubDate></item>`,
    );
    return `<rss><channel>${items.join('')}</channel></rss>`;
  });
  news = new News({ sources: [{ name: 'demo', feed: 'feed' }], load, now: () => now });

  const folder = await mkdtemp(path.join(os.tmpdir(), 'mycast-'));
  await writeFile(path.join(folder, 'secret.txt'), 'secret');
  await mkdir(path.join(folder, 'dist'));
  await writeFile(path.join(folder, 'dist/index.html'), '<h1>app</h1>');
  server = createApp({ news, root: path.join(folder, 'dist') });
  await new Promise((done) => server.listen(0, done));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => server.close());

test('listing reads only the feed, once for ten minutes', async () => {
  await Promise.all([news.list(), news.list()]);
  expect((await news.list()).articles.map((a) => a.id)).toEqual([page(2), page(1)]);
  expect(load.mock.calls).toEqual([['feed']]);
  now += 11 * 60 * 1000;
  await news.list();
  expect(load).toHaveBeenCalledTimes(2);
});

test('opens an article page once, and remembers it after a feed refresh', async () => {
  await Promise.all([news.audio(page(1)), news.audio(page(1))]);
  now += 11 * 60 * 1000;
  await news.list();
  expect(await news.audio(page(1))).toMatchObject({ audioUrl: 'https://news.example/1.mp3', audioFrom: 'player' });
  expect(load.mock.calls.filter(([url]) => url === page(1))).toHaveLength(1);
});

test('looks again later when an article had no audio', async () => {
  expect((await news.audio(page(2))).audioUrl).toBeNull();
  await news.audio(page(2));
  expect(load).toHaveBeenCalledTimes(2);
  now += 16 * 60 * 1000;
  await news.audio(page(2));
  expect(load.mock.calls.filter(([url]) => url === page(2))).toHaveLength(2);
});

test('keeps the list when the feed fails', async () => {
  await news.list();
  feedDown = true;
  now += 11 * 60 * 1000;
  expect((await news.list()).articles).toHaveLength(2);
});

test('serves the app and the API', async () => {
  expect(await (await fetch(`${base}/`)).text()).toBe('<h1>app</h1>');
  expect((await (await fetch(`${base}/api/articles`)).json()).articles).toHaveLength(2);
  const audio = await fetch(`${base}/api/audio?id=${encodeURIComponent(page(1))}`);
  expect((await audio.json()).audioUrl).toBe('https://news.example/1.mp3');
});

test('never opens pages that are not in the feed', async () => {
  expect((await fetch(`${base}/api/audio?id=http://192.168.0.1/`)).status).toBe(404);
  expect(load.mock.calls).toEqual([['feed']]);
});

test('serves nothing outside the app folder', async () => {
  for (const target of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/%', '/nope']) {
    // http.request sends the path as written; fetch would clean it up first.
    const status = await new Promise((done) =>
      http.get({ port: server.address().port, path: target }, (r) => (r.resume(), done(r.statusCode))),
    );
    expect([400, 404]).toContain(status);
  }
});
