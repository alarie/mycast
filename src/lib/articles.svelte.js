import { player } from './player.svelte.js';

const STALE_MS = 5 * 60 * 1000;

// The article list, as published by scripts/fetch-articles.mjs.
class Articles {
  all = $state([]);
  updatedAt = $state(null);
  status = $state('loading'); // loading | ready | error
  #loadedAt = 0;

  async refresh({ force = false } = {}) {
    if (!force && Date.now() - this.#loadedAt < STALE_MS) return;
    if (!this.all.length) this.status = 'loading';
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}articles.json`, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      this.all = data.articles.filter((article) => article.audioUrl);
      this.updatedAt = data.updatedAt;
      this.status = 'ready';
      this.#loadedAt = Date.now();
      player.setArticles(this.all);
    } catch {
      // Keep showing the list we have; only an empty screen is an error.
      if (!this.all.length) this.status = 'error';
    }
  }
}

export const articles = new Articles();
