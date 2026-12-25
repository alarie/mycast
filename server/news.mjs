// Articles and their recordings, fetched only when the app asks and kept in
// memory. A restart forgets everything, which is fine: it is looked up again.
import { findAudio, parseFeed } from '../scripts/lib/parse.mjs';

const MINUTE = 60 * 1000;
const FEED_MS = 10 * MINUTE;
const FEED_RETRY_MS = MINUTE;
// A recording may appear after the article. Shorter than the 5 minutes after
// which the app asks again (WAIT_CHECK_MS in src/lib/player.svelte.js).
const NO_AUDIO_MS = 4 * MINUTE;
const KEEP_MS = 3 * 24 * 60 * MINUTE;

export class News {
  #articles = new Map();
  #updatedAt = null;
  #nextRead = 0;
  #reading = null;
  #lookups = new Map();

  // `load(url)` returns the text at a URL.
  constructor({ sources, load, now = Date.now }) {
    this.sources = sources;
    this.load = load;
    this.now = now;
  }

  async list() {
    if (this.now() >= this.#nextRead) {
      // Simultaneous visitors share one request.
      this.#reading ??= this.#read().finally(() => (this.#reading = null));
      await this.#reading;
    }
    const articles = [...this.#articles.values()]
      .map(({ checkedAt, ...article }) => article)
      .sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
    return { updatedAt: this.#updatedAt, articles };
  }

  // Returns null for an unknown id: only pages from the feeds are ever opened.
  async audio(id) {
    if (!this.#articles.has(id)) await this.list();
    const article = this.#articles.get(id);
    if (!article) return null;
    const recent = article.checkedAt && this.now() - article.checkedAt < NO_AUDIO_MS;
    if (!article.audioUrl && !recent) {
      if (!this.#lookups.has(id)) {
        this.#lookups.set(id, this.#lookUp(article).finally(() => this.#lookups.delete(id)));
      }
      await this.#lookups.get(id);
    }
    const { audioUrl, audioFrom, duration } = article;
    return { audioUrl, audioFrom, duration };
  }

  async #lookUp(article) {
    const html = await this.load(article.url);
    Object.assign(article, findAudio(html, article.url), { checkedAt: this.now() });
  }

  async #read() {
    let working = 0;
    await Promise.all(
      this.sources.map(async (source) => {
        try {
          for (const item of parseFeed(source.name, await this.load(source.feed))) {
            // Update in place: a lookup may be holding on to the article.
            const { audioUrl, audioFrom, duration, ...rest } = item;
            const known = this.#articles.get(item.id);
            if (known) Object.assign(known, rest);
            else this.#articles.set(item.id, item);
          }
          working += 1;
        } catch (error) {
          console.error(`${source.name}: feed failed (${error.message})`);
        }
      }),
    );
    for (const [id, article] of this.#articles) {
      if (this.now() - Date.parse(article.published) > KEEP_MS) this.#articles.delete(id);
    }
    if (working) this.#updatedAt = new Date(this.now()).toISOString();
    this.#nextRead = this.now() + (working ? FEED_MS : FEED_RETRY_MS);
  }
}
