// LOGIN step for the E2E journeys. Uses your real account — nothing is bypassed.
//
// 1. If e2e/.auth/user.json holds a session that still works (the app refreshes
//    expired tokens by itself), it is re-saved and the run continues.
// 2. Otherwise a NORMAL Chrome window opens on the app's login page and YOU sign
//    in (e.g. "Login with Google").
//
// Why a normal window: Google refuses sign-in in a browser that Playwright
// controls ("This browser or app may not be secure"). So Chrome is started
// plainly (own profile in e2e/.auth/chrome-profile) and Playwright does NOT
// attach while you sign in. It only reads the tab's address from Chrome's
// local debug list (http://127.0.0.1:9333/json/list). Once you are back on
// localhost:4200 it connects, reads the app's tokens from localStorage, saves
// them, and closes that window. Your password is never seen or typed by it.
import { chromium, expect, test as setup, type Page } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { AUTH_FILE } from '../../playwright.e2e.config';

const APP = 'http://localhost:4200';
const DEBUG_PORT = 9333;
const PROFILE_DIR = path.resolve('e2e/.auth/chrome-profile');
const LOGIN_WAIT_MS = 5 * 60_000;

/** True when the backend accepts this session. DataFlow Hub is always part of the running system. */
async function sessionWorks(page: Page): Promise<boolean> {
  const health = page.waitForResponse(r => r.url().endsWith('/prod/health') && r.request().method() === 'GET', { timeout: 30_000 })
    .catch(() => null);
  await page.goto('/dataflow-hub');
  const res = await health;
  if (res && res.status() !== 401) return true;
  console.log(`  Session check: ${res ? 'the backend refused the token' : 'no answer from the backend (is Docker running?)'}; page is ${page.url()}`);
  return false;
}

function chromePath(): string {
  const candidates = [
    process.env['CHROME_PATH'],
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    `${process.env['LOCALAPPDATA']}/Google/Chrome/Application/chrome.exe`,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter((p): p is string => !!p);
  const found = candidates.find(p => fs.existsSync(p));
  if (!found) throw new Error('Google Chrome not found. Install it, or set CHROME_PATH to chrome.exe.');
  return found;
}

function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
  else child.kill('SIGTERM');
}

/** Addresses of the open tabs, read without attaching to the browser. */
async function tabUrls(): Promise<string[]> {
  try {
    const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
    const targets = await res.json() as { type: string; url: string }[];
    return targets.filter(t => t.type === 'page').map(t => t.url);
  } catch {
    return [];
  }
}

/** Connects only now (you are on the app, not on Google) and copies the session. */
async function saveSessionFromChrome(): Promise<boolean> {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${DEBUG_PORT}`);
  try {
    const context = browser.contexts()[0];
    const page = context?.pages().find(p => p.url().startsWith(APP));
    if (!page) return false;
    const hasToken = await page.evaluate(() => !!localStorage.getItem('access_token'));
    if (!hasToken) return false;
    await context.storageState({ path: AUTH_FILE });
    return true;
  } finally {
    await browser.close().catch(() => undefined); // disconnects; does not close your window
  }
}

async function loginInNormalChrome(): Promise<void> {
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const chrome = spawn(chromePath(), [
    `--user-data-dir=${PROFILE_DIR}`,
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--new-window',
    `${APP}/dataflow-hub`,
  ], { stdio: 'ignore', detached: process.platform !== 'win32' });

  console.log(
    '\n  ┌────────────────────────────────────────────────────────────────┐' +
    '\n  │  A normal Chrome window opened. Please log in there             │' +
    '\n  │  (e.g. "Login with Google"). The tests continue by themselves   │' +
    '\n  │  once you are back on the app. Waiting up to 5 minutes.         │' +
    '\n  └────────────────────────────────────────────────────────────────┘\n');

  const deadline = Date.now() + LOGIN_WAIT_MS;
  const started = Date.now();
  let leftApp = false;
  try {
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 1500));
      const urls = await tabUrls();
      if (urls.some(u => u && !u.startsWith(APP) && !u.startsWith('chrome') && !u.startsWith('about:'))) leftApp = true;
      const onApp = urls.some(u => u.startsWith(APP) && !u.startsWith(`${APP}/callback`));
      // Check once you came back from the login page — or, if the profile was
      // already signed in and never left the app, after a few seconds.
      if (onApp && (leftApp || Date.now() - started > 8000) && await saveSessionFromChrome()) {
        console.log('  Login saved to e2e/.auth/user.json (git-ignored). Closing that window.\n');
        return;
      }
    }
    throw new Error('Timed out waiting for login (5 minutes). Run again to retry.');
  } finally {
    killTree(chrome);
  }
}

setup('signed-in session', async ({ browser }) => {
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });

  if (fs.existsSync(AUTH_FILE)) {
    const saved = await browser.newContext({ storageState: AUTH_FILE });
    const ok = await sessionWorks(await saved.newPage());
    if (ok) {
      await saved.storageState({ path: AUTH_FILE }); // keep refreshed tokens
      await saved.close();
      return;
    }
    await saved.close();
    console.log('\n  Saved login has expired.');
  }

  await loginInNormalChrome();

  // Prove the saved session really works against the API.
  const ctx = await browser.newContext({ storageState: AUTH_FILE });
  const works = await sessionWorks(await ctx.newPage());
  await ctx.storageState({ path: AUTH_FILE });
  await ctx.close();
  expect(works, 'logged in, but the backend still refuses the token').toBe(true);
});
