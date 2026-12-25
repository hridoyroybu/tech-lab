import { DestroyRef, inject } from '@angular/core';

/**
 * Calls `fn` every `ms` while the tab is visible; stops when the component is
 * destroyed. Skips a tick if the previous call is still running.
 */
export function startPolling(fn: () => Promise<unknown>, ms: number): { now: () => void } {
  const destroyRef = inject(DestroyRef);
  let busy = false;
  const tick = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try { await fn(); } catch { /* the page shows its own error state */ } finally { busy = false; }
  };
  const id = setInterval(tick, ms);
  destroyRef.onDestroy(() => clearInterval(id));
  void tick();
  return { now: () => void tick() };
}
