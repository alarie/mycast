import { registerSW } from 'virtual:pwa-register';
import { player } from './player.svelte.js';

// Installs a new app version as soon as nothing is playing. An installed iOS
// app can stay in memory for days, so look for a version on every return to it.
export function startUpdates() {
  let waiting = false;

  const apply = () => {
    if (waiting && !player.playing) update(true);
  };

  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      waiting = true;
      apply();
    },
    onRegisteredSW(_url, registration) {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        apply();
        registration?.update().catch(() => {});
      });
    },
  });
}
