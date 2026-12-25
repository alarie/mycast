<script>
  import { fade } from 'svelte/transition';
  import { ago, minutes } from '../lib/format.js';
  import { rowSlide } from '../lib/scroll.js';

  let { article, position, waiting, announce, heard, playing, ontoggle } = $props();
  // Set by findAudio() in scripts/lib/parse.mjs. 'link' is the least certain.
  const FOUND = {
    feed: 'from the RSS feed',
    metadata: 'from page data',
    player: 'from the page’s player',
    link: 'from a link in the page (may not match)',
  };
  const ticked = $derived(position > 0);
</script>

<li class={{ heard, playing }} data-id={article.id} transition:rowSlide>
  <!-- Stays in place under the note, so the row keeps its height. -->
  <div class={['article', { replaced: announce }]} inert={announce}>
    <button class="row" role="checkbox" aria-checked={waiting ? 'mixed' : ticked} onclick={ontoggle}>
      <!-- The number is the place in the queue. -->
      <span class={['tick', { ticked, waiting }]} aria-hidden="true">{ticked ? position : waiting ? '…' : ''}</span>
      <span class="text">
        {#if article.kicker}<span class="kicker">{article.kicker}</span>{/if}
        <span class="title">{article.title}</span>
        <span class="meta">
          {playing ? 'Playing · ' : heard ? 'Heard · ' : ''}{waiting ? 'Waiting for audio · ' : ''}{ago(article.published)}{article.duration
            ? ` · ${minutes(article.duration)}`
            : ''}
        </span>
        {#if FOUND[article.audioFrom]}<span class="meta">Audio {FOUND[article.audioFrom]}</span>{/if}
      </span>
    </button>
    <a href={article.url} target="_blank" rel="noopener" aria-label={`Read “${article.title}”`}>Read</a>
  </div>
  {#if announce}
    <p class="note" role="status" in:fade={{ duration: 250, delay: 150 }}>
      <strong>No audio yet</strong>
      <span>It will be added to the end of your playlist once it is available.</span>
    </p>
  {/if}
</li>

<style>
  li {
    display: grid;
    border-bottom: 1px solid var(--line);
  }
  .article,
  .note {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .article {
    display: flex;
    align-items: stretch;
    transition: opacity 200ms;
  }
  .article.replaced {
    opacity: 0;
  }
  .note {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    margin: 0;
    padding: 8px var(--edge);
    background: var(--surface);
    font-size: 0.875rem;
    line-height: 1.35;
  }
  .note strong {
    color: var(--accent);
  }
  .row {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 14px;
    padding: 14px 0 14px var(--edge);
    text-align: left;
  }
  .tick {
    flex: none;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 2px solid var(--control);
    border-radius: 50%;
    font-size: 0.875rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .tick.ticked {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
  }
  .tick.waiting {
    border-color: var(--accent);
    border-style: dashed;
    color: var(--accent);
  }
  .text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
    overflow-wrap: break-word;
  }
  .kicker,
  .meta {
    color: var(--muted);
    font-size: 0.8125rem;
  }
  .title {
    font-size: 1.0625rem;
    font-weight: 600;
    line-height: 1.3;
  }
  .heard:not(.playing) .title {
    color: var(--muted);
    font-weight: 500;
  }
  .playing .title,
  .playing .meta {
    color: var(--accent);
  }
  a {
    display: flex;
    align-items: center;
    padding: 0 var(--edge) 0 14px;
    color: var(--muted);
    font-size: 0.875rem;
    text-decoration: none;
  }
</style>
