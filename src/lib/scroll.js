import { tick } from 'svelte';
import { slide } from 'svelte/transition';

// Rows above this line are out of sight: behind the sticky section bar.
const topEdge = () => document.querySelector('nav')?.getBoundingClientRect().bottom ?? 0;

// Opens or closes a row. Out of sight it happens at once, so that
// keepScrollPosition() can make up for it in a single step.
export function rowSlide(node) {
  const { top, bottom } = node.getBoundingClientRect();
  const hidden = bottom <= topEdge() || top >= window.innerHeight;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return slide(node, { duration: hidden || still ? 0 : 350 });
}

// Call just before the list changes. Keeps the first visible row where it is
// when rows above it come or go. At the very top, new rows may push it down.
export async function keepScrollPosition(ids) {
  if (window.scrollY <= 0) return;
  const edge = topEdge();
  const staying = new Set(ids);
  const anchor = [...document.querySelectorAll('li[data-id]')].find(
    (row) => row.getBoundingClientRect().bottom > edge && staying.has(row.dataset.id),
  );
  if (!anchor) return;
  const before = anchor.getBoundingClientRect().top;
  await tick();
  const moved = anchor.isConnected ? anchor.getBoundingClientRect().top - before : 0;
  if (moved) window.scrollBy(0, moved);
}
