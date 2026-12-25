import { expect, test } from 'vitest';
import { findAudio, parseFeed, seconds } from '../scripts/lib/parse.mjs';

// Made-up pages covering common ways to embed audio, not copies of real ones.
const page = 'https://news.example/politik/article1.html';

test('reads a feed', () => {
  const [article, ...rest] = parseFeed(
    'demo',
    `<rss><channel><item>
      <title><![CDATA[Streit im Kabinett: Minister &amp; Kanzler einigen sich]]></title>
      <link>${page}</link><pubDate>Fri, 25 Dec 2026 08:00:00 +0100</pubDate>
      <enclosure url="https://news.example/a.jpg" type="image/jpeg"/>
    </item></channel></rss>`,
  );
  expect(rest).toEqual([]);
  expect(article).toMatchObject({
    id: page,
    section: 'Politik',
    kicker: 'Streit im Kabinett',
    title: 'Minister & Kanzler einigen sich',
    published: '2026-12-25T07:00:00.000Z',
    image: 'https://news.example/a.jpg',
    audioUrl: null,
  });
});

test('rejects something that is not a feed', () => {
  expect(() => parseFeed('demo', '<html><body>Blocked</body></html>')).toThrow();
});

test('finds audio in JSON-LD, with its length', () => {
  const html = `<script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","audio":
    {"@type":"AudioObject","contentUrl":"https://cdn.example/1.mp3","duration":"PT3M20S"}}]}</script>`;
  expect(findAudio(html, page)).toEqual({ audioUrl: 'https://cdn.example/1.mp3', audioFrom: 'metadata', duration: 200 });
});

test('finds audio in an audio tag', () => {
  const html = '<audio controls><source src="/audio/1?a=1&amp;b=2" type="audio/mpeg"></audio>';
  expect(findAudio(html, page)).toMatchObject({ audioUrl: 'https://news.example/audio/1?a=1&b=2', audioFrom: 'player' });
});

test('finds audio in escaped player settings', () => {
  const html = String.raw`<div data-config="{&quot;src&quot;:&quot;https:\/\/cdn.example\/1.mp3?v=2&quot;}">`;
  expect(findAudio(html, page)).toMatchObject({ audioUrl: 'https://cdn.example/1.mp3?v=2', audioFrom: 'link' });
});

test('reports no audio when there is none', () => {
  expect(findAudio('<p>Artikel anhören</p><a href="https://x.example/a.html">x</a>', page)).toBeNull();
});

test('reads durations', () => {
  expect([seconds('PT1H2M3S'), seconds('95'), seconds('soon'), seconds(undefined)]).toEqual([3723, 95, null, null]);
});
