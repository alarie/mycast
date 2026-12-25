// Writes public/articles.json: recent articles and the address of their
// recordings. Runs in GitHub Actions because browsers may not read other sites.
// Only titles and links are stored; audio streams from the publisher.
import { mkdir, writeFile } from 'node:fs/promises';
import { audioHints, findAudio, parseFeed } from './lib/parse.mjs';
import { sources } from './sources.mjs';

const KEEP_MS = 3 * 24 * 60 * 60 * 1000;
const RECHECK_MS = 6 * 60 * 60 * 1000; // a recording may appear after the article
const MAX_ARTICLES = 200;
const PARALLEL = 4;

async function get(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'mycast (personal article reader)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

const warn = (message) => console.log(`::warning::${message.replace(/\s+/g, ' ')}`);

// The live site is the memory between runs, so nothing has to be committed.
async function previousArticles() {
  const site = process.env.SITE_URL?.replace(/\/$/, '');
  if (!site) return [];
  try {
    return (await (await get(`${site}/articles.json`)).json()).articles;
  } catch (error) {
    console.log(`No previous list (${error.message}). Normal on the first run.`);
    return [];
  }
}

async function publish(list) {
  await mkdir('public', { recursive: true });
  await writeFile('public/articles.json', JSON.stringify(list));
}

if (process.env.REUSE_LIST === 'true') {
  // An error here stops the deployment, which keeps the current site and list.
  const list = await (await get(`${process.env.SITE_URL.replace(/\/$/, '')}/articles.json`)).json();
  await publish(list);
  console.log(`Reused the published list (${list.articles.length} articles). No news site contacted.`);
  process.exit(0);
}

const now = Date.now();
const age = (article) => now - Date.parse(article.published);
const known = new Map((await previousArticles()).map((article) => [article.id, article]));

let working = 0;
for (const source of sources) {
  try {
    const items = parseFeed(source.name, await (await get(source.feed)).text());
    working += 1;
    console.log(`${source.name}: ${items.length} articles in the feed`);
    for (const item of items) {
      const old = known.get(item.id);
      if (old?.audioFrom) {
        const { audioUrl, audioFrom, duration } = old;
        Object.assign(item, { audioUrl, audioFrom, duration });
      }
      // Entries saved before audioFrom existed are looked up again.
      known.set(item.id, { ...item, checked: old?.checked && !(old.audioUrl && !old.audioFrom) });
    }
  } catch (error) {
    warn(`${source.name}: feed failed (${error.message}), keeping its previous articles`);
  }
}

const articles = [...known.values()]
  .filter((article) => age(article) < KEEP_MS)
  .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
  .slice(0, MAX_ARTICLES);

const todo = articles.filter((a) => !a.audioUrl && (!a.checked || age(a) < RECHECK_MS));
const queue = [...todo];
let hinted = false;
let failed = 0;

async function worker() {
  for (let article; (article = queue.shift()); ) {
    try {
      const html = await (await get(article.url)).text();
      Object.assign(article, findAudio(html, article.url), { checked: true });
      if (!article.audioUrl && !hinted) {
        const hints = audioHints(html);
        if (hints.length) {
          hinted = true;
          console.log(`No audio recognised in ${article.url}. Mentions of audio in the page:`);
          for (const hint of hints) console.log(`  | ${hint}`);
        }
      }
    } catch (error) {
      failed += 1;
      console.log(`Skipped ${article.url}: ${error.message}`);
    }
  }
}
await Promise.all(Array.from({ length: PARALLEL }, worker));

const playable = articles.filter((article) => article.audioUrl).length;
console.log(`${todo.length} pages checked, ${failed} failed. ${playable} of ${articles.length} articles have audio.`);
for (const how of ['feed', 'metadata', 'player', 'link']) {
  const found = articles.filter((article) => article.audioFrom === how);
  if (found.length) console.log(`  ${how}: ${found.length}, e.g. ${found[0].url} -> ${found[0].audioUrl}`);
}
const different = new Set(articles.flatMap((article) => article.audioUrl ?? [])).size;
if (different < playable) warn(`${playable} articles share ${different} recordings, so some audio does not match its article`);
if (articles.length && !playable) warn('No article has audio. See "Mentions of audio" in this log, then adjust findAudio() in scripts/lib/parse.mjs');

// Never fails the deployment: app changes should go live even if a source is down.
await publish({ updatedAt: working ? new Date(now).toISOString() : null, articles });
