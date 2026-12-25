<script>
  import { articles } from './lib/articles.svelte.js';
  import { player } from './lib/player.svelte.js';
  import { ago } from './lib/format.js';
  import { keepScrollPosition } from './lib/scroll.js';
  import ArticleRow from './components/ArticleRow.svelte';
  import PlayerBar from './components/PlayerBar.svelte';

  const ALL = 'All';
  const WAITING = 'Waiting';
  let section = $state(ALL);

  const waitingIds = $derived(player.waiting.map(({ id }) => id));
  const sections = $derived([
    ALL,
    ...(waitingIds.length ? [WAITING] : []),
    ...new Set(articles.all.map((article) => article.section)),
  ]);
  // Falls back to All when a refresh removes the last article of a section.
  const active = $derived(sections.includes(section) ? section : ALL);
  const visible = $derived(
    articles.all.filter((article) => {
      if (active === WAITING) return waitingIds.includes(article.id);
      // Waiting articles leave the other lists, once their note has been shown.
      if (waitingIds.includes(article.id) && !player.announcing.includes(article.id)) return false;
      return active === ALL || article.section === active;
    }),
  );

  let shown;
  $effect.pre(() => {
    const ids = visible.map(({ id }) => id);
    if (shown === active) keepScrollPosition(ids);
    shown = active;
  });

  articles.refresh();

  $effect(() => {
    const timer = setInterval(() => player.checkWaiting(), 30 * 1000);
    return () => clearInterval(timer);
  });

  function onVisibility() {
    if (document.visibilityState !== 'visible') return;
    articles.refresh();
    player.checkWaiting();
  }
</script>

<svelte:document onvisibilitychange={onVisibility} />

<header>
  <h1>mycast</h1>
  <button class="refresh" onclick={() => articles.refresh({ force: true })}>
    {articles.updatedAt ? `Updated ${ago(articles.updatedAt)}` : 'Refresh'}
  </button>
</header>

{#if sections.length > 2}
  <nav aria-label="Sections">
    {#each sections as name (name)}
      <button aria-pressed={name === active} onclick={() => (section = name)}>
        {name === WAITING ? `${WAITING} (${waitingIds.length})` : name}
      </button>
    {/each}
  </nav>
{/if}

<main>
  {#if articles.status === 'loading'}
    <p class="notice">Loading articles…</p>
  {:else if articles.status === 'error'}
    <div class="notice">
      <p>The article list could not be loaded.</p>
      <button class="retry" onclick={() => articles.refresh({ force: true })}>Try again</button>
    </div>
  {:else if !visible.length}
    <p class="notice">No articles right now.</p>
  {:else}
    <!-- A new list per section, so that switching does not animate every row. -->
    {#key active}
      <ul>
        {#each visible as article (article.id)}
          <ArticleRow
            {article}
            position={player.queue.indexOf(article.id) + 1}
            waiting={waitingIds.includes(article.id)}
            announce={active !== WAITING && waitingIds.includes(article.id)}
            heard={player.heard.includes(article.id)}
            playing={player.started && player.queue[0] === article.id}
            ontoggle={() => player.toggle(article.id)}
          />
        {/each}
      </ul>
    {/key}
  {/if}
  <p class="version">Version {__APP_VERSION__}</p>
</main>

<PlayerBar articles={articles.all} />

<style>
  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: calc(env(safe-area-inset-top) + 16px) var(--edge) 8px;
  }
  h1 {
    margin: 0;
    font-size: 2rem;
    font-weight: 800;
    letter-spacing: -0.035em;
  }
  .refresh {
    min-height: 44px;
    color: var(--muted);
    font-size: 0.875rem;
  }
  nav {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    gap: 8px;
    overflow-x: auto;
    scrollbar-width: none;
    padding: calc(env(safe-area-inset-top) + 4px) var(--edge) 8px;
    margin-top: calc(-1 * env(safe-area-inset-top));
    background: var(--bg);
  }
  nav button {
    flex: none;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 22px;
    background: var(--surface);
    font-size: 0.9375rem;
  }
  nav button[aria-pressed='true'] {
    background: var(--ink);
    color: var(--bg);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .notice {
    padding: 48px var(--edge);
    color: var(--muted);
    text-align: center;
  }
  .retry {
    min-height: 44px;
    padding: 0 20px;
    border-radius: 22px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .version {
    padding: 16px var(--edge);
    margin: 0;
    color: var(--muted);
    font-size: 0.75rem;
  }
</style>
