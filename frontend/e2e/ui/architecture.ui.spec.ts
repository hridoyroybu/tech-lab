// UI tests of the three Architecture pages: Low Level Design, Design Principles, Design Patterns.
// They need no backend. The logic of the examples is covered by unit tests; here
// we check that the pages open, react to clicks and fit on every screen.
import { expect, test, type Page } from '@playwright/test';
import { fakeLogin } from './support/mock-inventory';

const problems: string[] = [];

async function open(page: Page, path: string): Promise<void> {
  problems.length = 0;
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  await fakeLogin(page);
  await page.route(/^http:\/\/localhost:3000\//, r => r.fulfill({ status: 200, json: {} }));
  await page.goto(path);
  await expect(page.locator('.lesson-page h1')).toBeVisible();
}

const LLD = ['', 'diagrams', 'examples', 'practice', 'parking-lot', 'vending-machine', 'split-expenses', 'lru-cache', 'seat-booking', 'elevator', 'inventory-order'];
const PRINCIPLES = ['S', 'O', 'L', 'I', 'D', 'KISS', 'YAGNI', 'DRY', 'together', 'quiz'];
const PATTERNS = ['', 'singleton', 'factory', 'builder', 'prototype', 'adapter', 'decorator', 'facade', 'proxy', 'observer', 'strategy', 'command', 'state'];

test.describe('every view opens without errors and fits the screen', () => {
  const pages = [
    { name: 'Low Level Design', paths: LLD.map(v => `/low-level-design${v && `?view=${v}`}`) },
    { name: 'Design Principles', paths: PRINCIPLES.map(p => `/solid?p=${p}`) },
    { name: 'Design Patterns', paths: PATTERNS.map(p => `/design-patterns${p && `?p=${p}`}`) },
  ];
  // 760: the sidebar of the app always takes 230 pixels, so the app has no phone layout yet.
  for (const { name, paths } of pages) {
    for (const [device, width] of [['computer', 1400], ['small window', 760]] as const) {
      test(`${name} on a ${device}`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width, height: 900 });
        await open(page, paths[0]);
        for (const path of paths) {
          await page.goto(path);
          await expect(page.locator('.lesson-page h2').first()).toBeVisible();
          const tooWide = await page.evaluate(() => {
            const main = document.querySelector('.main-content')!;
            return main.scrollWidth - main.clientWidth;
          });
          expect(tooWide, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
        }
        expect(problems).toEqual([]);
      });
    }
  }
});

test.describe('Low Level Design', () => {
  test('from the list to an example, and the demo runs the real classes', async ({ page }) => {
    await open(page, '/low-level-design?view=examples');
    await page.getByRole('link', { name: /Parking lot/i }).first().click();
    await expect(page).toHaveURL(/view=parking-lot/);
    await page.getByRole('button', { name: /car arrives/ }).click();
    await expect(page.locator('#lld-demo app-calls li').first()).toContainText('enter');
  });

  test('the step-by-step diagram moves with every click', async ({ page }) => {
    await open(page, '/low-level-design?view=seat-booking');
    const flow = page.locator('app-sequence-diagram');
    await flow.getByRole('button', { name: 'Walk through it' }).click();
    await expect(flow).toContainText('Step 1 of');
    await flow.getByRole('button', { name: 'Next step' }).click();
    await expect(flow).toContainText('Step 2 of');
  });

  test('an idea leads to its pattern, and from there to its principle', async ({ page }) => {
    await open(page, '/low-level-design?view=parking-lot');
    await page.locator('#lld-why').getByRole('link', { name: 'Strategy' }).click();
    await expect(page.getByRole('heading', { name: 'Strategy', level: 2 })).toBeVisible();
    await page.getByRole('link', { name: 'Read about this principle' }).click();
    await expect(page.getByRole('heading', { name: 'Open / Closed', level: 2 })).toBeVisible();
  });
});

test.describe('Design Principles', () => {
  test('a change request shows what must be edited', async ({ page }) => {
    await open(page, '/solid?p=O');
    const simulator = page.locator('app-change-simulator');
    await simulator.getByRole('button', { name: 'Add payment by bank transfer' }).click();
    await expect(simulator.locator('.score')).toHaveText(['Edit 1 · add 0', 'Edit 0 · add 1']);
    await expect(simulator.locator('.mark-add')).toHaveCount(1);
    await page.getByRole('navigation', { name: 'Principles' }).getByRole('link', { name: /KISS/ }).click();
    await expect(page.locator('.mark-add')).toHaveCount(0);
  });

  test('the quiz counts right answers and explains wrong ones', async ({ page }) => {
    await open(page, '/solid?p=quiz');
    await page.getByRole('button', { name: 'Liskov Substitution' }).click();
    await expect(page.getByText('Right.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Next question' }).click();
    await expect(page.getByText('Question 2 of 8 · 1 right so far')).toBeVisible();
    await page.getByRole('button', { name: 'KISS' }).click();
    await expect(page.getByText('Not quite. It is Open / Closed.')).toBeVisible();
  });
});

test.describe('Design Patterns', () => {
  test('find a pattern by its problem', async ({ page }) => {
    await open(page, '/design-patterns');
    await page.getByRole('link', { name: /I need undo/ }).click();
    await expect(page).toHaveURL(/p=command/);
    await page.getByRole('button', { name: 'Write a word' }).click();
    await page.getByRole('button', { name: 'Capital letters' }).click();
    await expect(page.locator('app-pattern-demo')).toContainText('HELLO');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.locator('.tiles')).toContainText('Hello');
  });

  test('the state diagram follows the demo', async ({ page }) => {
    await open(page, '/design-patterns?p=state');
    await page.getByRole('button', { name: 'edit()' }).click();
    await page.getByRole('button', { name: 'next()' }).click();
    await expect(page.locator('app-flow-diagram .active')).toContainText('Review');
  });
});

test('every button of every demo can be pressed without an error', async ({ page }) => {
  test.setTimeout(90_000);
  const demos = [
    ...LLD.slice(4, 10).map(v => ({ path: `/low-level-design?view=${v}`, area: '#lld-demo' })),
    ...PATTERNS.slice(1).map(p => ({ path: `/design-patterns?p=${p}`, area: 'app-pattern-demo' })),
  ];
  await open(page, demos[0].path);
  for (const { path, area } of demos) {
    await page.goto(path);
    await expect(page.locator(area).getByRole('button').first()).toBeVisible();
    // Twice: some buttons are only switched on after another one was pressed.
    const pressed = await page.locator(area).evaluate(async el => {
      let n = 0;
      for (let round = 0; round < 2; round++) {
        for (const b of Array.from(el.querySelectorAll<HTMLButtonElement>('button'))) {
          if (!b.isConnected || b.disabled) continue;
          b.click(); n++;
          await new Promise(r => setTimeout(r, 5));
        }
      }
      return n;
    });
    expect(pressed, path).toBeGreaterThan(1);
    expect(problems, path).toEqual([]);
  }
});
