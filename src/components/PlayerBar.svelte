<script>
  import { player } from '../lib/player.svelte.js';
  import { clock, minutes } from '../lib/format.js';

  let { articles } = $props();

  const count = $derived(player.queue.length);
  const queued = $derived(articles.filter((article) => player.queue.includes(article.id)));
  // Only shown when every ticked article has a known length.
  const total = $derived(
    queued.length && queued.every((article) => article.duration)
      ? queued.reduce((sum, article) => sum + article.duration, 0)
      : 0,
  );
</script>

{#if player.current || player.message}
  <section aria-label="Player">
    {#if player.message}<p class="message" role="status">{player.message}</p>{/if}

    {#if !player.current}
      <button class="dismiss" onclick={() => (player.message = '')}>OK</button>
    {:else if !player.started}
      <div class="start">
        <button class="clear" onclick={() => player.clear()}>Clear</button>
        <button class="play-all" onclick={() => player.play()}>
          Play {count}
          {count === 1 ? 'article' : 'articles'}{total ? ` · ${minutes(total)}` : ''}
        </button>
      </div>
    {:else}
      <p class="now">{player.current.title}</p>
      <input
        type="range"
        min="0"
        max={player.duration || 1}
        step="1"
        value={player.time}
        style:--progress={`${player.duration ? (player.time / player.duration) * 100 : 0}%`}
        oninput={(event) => player.seek(Number(event.currentTarget.value))}
        aria-label="Position"
        aria-valuetext={clock(player.time)}
      />
      <div class="times">
        <span>{clock(player.time)}</span>
        <span>{count > 1 ? `${count - 1} more after this` : 'Last one'}</span>
        <span>{player.duration ? clock(player.duration) : '–:––'}</span>
      </div>
      <div class="controls">
        <button onclick={() => player.cycleSpeed()} aria-label={`Speed ${player.speed}×`}>
          {player.speed}×
        </button>
        <button onclick={() => player.skip(-15)} aria-label="Back 15 seconds">−15</button>
        {#if player.playing}
          <button class="main" onclick={() => player.pause()} aria-label="Pause">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
          </button>
        {:else}
          <button class="main" onclick={() => player.play()} aria-label="Play">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.5v15l12-7.5z" /></svg>
          </button>
        {/if}
        <button onclick={() => player.skip(15)} aria-label="Forward 15 seconds">+15</button>
        <button onclick={() => player.next()} aria-label="Next article">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14l10-7zM16 5h3v14h-3z" /></svg>
        </button>
      </div>
    {/if}
  </section>
{/if}

<style>
  section {
    position: fixed;
    inset: auto 0 0;
    z-index: 2;
    max-width: var(--page);
    margin: 0 auto;
    padding: 14px var(--edge) calc(env(safe-area-inset-bottom) + 12px);
    background: var(--surface);
    border-top: 1px solid var(--line);
  }
  p {
    margin: 0;
  }
  .message {
    padding-bottom: 10px;
    font-size: 0.875rem;
  }
  .dismiss {
    width: 100%;
    min-height: 44px;
    border-radius: 22px;
    background: var(--bg);
    font-weight: 600;
  }
  .start {
    display: flex;
    gap: 10px;
  }
  .start button {
    min-height: 52px;
    border-radius: 26px;
    font-weight: 600;
  }
  .clear {
    padding: 0 18px;
    color: var(--muted);
  }
  .play-all,
  .main {
    background: var(--accent);
    color: var(--on-accent);
  }
  .play-all {
    flex: 1;
  }
  .now {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  input {
    display: block;
    width: 100%;
    height: 32px;
    margin: 0;
    background: none;
    appearance: none;
    -webkit-appearance: none;
  }
  input::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(to right, var(--accent) var(--progress), var(--control) var(--progress));
  }
  input::-webkit-slider-thumb {
    width: 18px;
    height: 18px;
    margin-top: -7px;
    border-radius: 50%;
    background: var(--accent);
    -webkit-appearance: none;
  }
  .times {
    display: flex;
    justify-content: space-between;
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  .controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 6px;
  }
  .controls button {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .controls .main {
    width: 60px;
    height: 60px;
  }
  svg {
    width: 28px;
    height: 28px;
    fill: currentColor;
  }
</style>
