import type { Page } from '@playwright/test';

/** Watch mode: shows the name of the running test, and a ring where the mouse clicks. */
export async function showWhatHappens(page: Page, title: string): Promise<void> {
  await page.addInitScript(name => {
    if (window !== window.top) return;
    addEventListener('DOMContentLoaded', () => {
      const bar = document.createElement('div');
      bar.textContent = `▶ ${name}`;
      bar.setAttribute('aria-hidden', 'true');
      bar.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:99999;pointer-events:none;max-width:90vw;' +
        'padding:10px 18px;border-radius:999px;background:#111827;color:#fff;font:600 15px system-ui;box-shadow:0 6px 24px #0006';
      document.documentElement.append(bar);
    });
    addEventListener('pointerdown', e => {
      const ring = document.createElement('div');
      ring.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;z-index:99999;` +
        'pointer-events:none;border:4px solid #f59e0b;border-radius:50%;box-sizing:border-box';
      document.documentElement.append(ring);
      ring.animate([{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], 700).onfinish = () => ring.remove();
    }, true);
  }, title);
}
