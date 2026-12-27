import { expect, test } from '../support/test';

const LLD = ['', 'diagrams', 'examples', 'practice', 'parking-lot', 'vending-machine', 'split-expenses', 'lru-cache', 'seat-booking', 'elevator', 'inventory-order'];
const PRINCIPLES = ['S', 'O', 'L', 'I', 'D', 'KISS', 'YAGNI', 'DRY', 'together', 'quiz'];
const PATTERNS = ['', 'singleton', 'factory', 'builder', 'prototype', 'adapter', 'decorator', 'facade', 'proxy', 'observer', 'strategy', 'command', 'state'];

test.describe('Architecture: every view opens without errors and fits the screen', () => {
  const pages = [
    { name: 'Low Level Design', paths: LLD.map(v => `/low-level-design${v && `?view=${v}`}`) },
    { name: 'Design Principles', paths: PRINCIPLES.map(p => `/solid?p=${p}`) },
    { name: 'Design Patterns', paths: PATTERNS.map(p => `/design-patterns${p && `?p=${p}`}`) },
  ];
  // 760: the sidebar of the app always takes 230 pixels, so the app has no phone layout yet.
  for (const { name, paths } of pages) {
    for (const [device, width] of [['computer', 1400], ['small window', 760]] as const) {
      test(`${name} on a ${device}`, async ({ app, page }) => {
        test.slow();
        await page.setViewportSize({ width, height: 900 });
        for (const path of paths) {
          await app.open(path);
          await expect(page.locator('.lesson-page h2').first()).toBeVisible();
          const tooWide = await page.evaluate(() => {
            const main = document.querySelector('.main-content')!;
            return main.scrollWidth - main.clientWidth;
          });
          expect(tooWide, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
        }
        expect(app.errors).toEqual([]);
      });
    }
  }
});

test.describe('Low Level Design', () => {
  test('from the list to an example, and the demo runs the real classes', async ({ app, page }) => {
    await app.open('/low-level-design?view=examples');
    await page.getByRole('link', { name: /Parking lot/i }).first().click();
    await expect(page).toHaveURL(/view=parking-lot/);
    await page.getByRole('button', { name: /car arrives/ }).click();
    await expect(page.locator('#lld-demo app-calls li').first()).toContainText('enter');
  });

  test('the step-by-step diagram moves with every click', async ({ app, page }) => {
    await app.open('/low-level-design?view=seat-booking');
    const flow = page.locator('app-sequence-diagram');
    await flow.getByRole('button', { name: 'Walk through it' }).click();
    await expect(flow).toContainText('Step 1 of');
    await flow.getByRole('button', { name: 'Next step' }).click();
    await expect(flow).toContainText('Step 2 of');
  });

  test('an idea leads to its pattern, and from there to its principle', async ({ app, page }) => {
    await app.open('/low-level-design?view=parking-lot');
    await page.locator('#lld-why').getByRole('link', { name: 'Strategy' }).click();
    await expect(page.getByRole('heading', { name: 'Strategy', level: 2 })).toBeVisible();
    await page.getByRole('link', { name: 'Read about this principle' }).click();
    await expect(page.getByRole('heading', { name: 'Open / Closed', level: 2 })).toBeVisible();
  });
});

test.describe('Design Principles', () => {
  test('a change request shows what must be edited', async ({ app, page }) => {
    await app.open('/solid?p=O');
    const simulator = page.locator('app-change-simulator');
    await simulator.getByRole('button', { name: 'Add payment by bank transfer' }).click();
    await expect(simulator.locator('.score')).toHaveText(['Edit 1 · add 0', 'Edit 0 · add 1']);
    await expect(simulator.locator('.mark-add')).toHaveCount(1);
    await page.getByRole('navigation', { name: 'Principles' }).getByRole('link', { name: /KISS/ }).click();
    await expect(page.locator('.mark-add')).toHaveCount(0);
  });

  test('the quiz counts right answers and explains wrong ones', async ({ app, page }) => {
    await app.open('/solid?p=quiz');
    await page.getByRole('button', { name: 'Liskov Substitution' }).click();
    await expect(page.getByText('Right.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Next question' }).click();
    await expect(page.getByText('Question 2 of 8 · 1 right so far')).toBeVisible();
    await page.getByRole('button', { name: 'KISS' }).click();
    await expect(page.getByText('Not quite. It is Open / Closed.')).toBeVisible();
  });
});

test.describe('Design Patterns', () => {
  test('find a pattern by its problem', async ({ app, page }) => {
    await app.open('/design-patterns');
    await page.getByRole('link', { name: /I need undo/ }).click();
    await expect(page).toHaveURL(/p=command/);
    await page.getByRole('button', { name: 'Write a word' }).click();
    await page.getByRole('button', { name: 'Capital letters' }).click();
    await expect(page.locator('app-pattern-demo')).toContainText('HELLO');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.locator('.tiles')).toContainText('Hello');
  });

  test('the state diagram follows the demo', async ({ app, page }) => {
    await app.open('/design-patterns?p=state');
    await page.getByRole('button', { name: 'edit()' }).click();
    await page.getByRole('button', { name: 'next()' }).click();
    await expect(page.locator('app-flow-diagram .active')).toContainText('Review');
  });
});

test('Architecture: every button of every demo can be pressed without an error', async ({ app, page }) => {
  test.slow();
  const demos = [
    ...LLD.slice(4, 10).map(v => ({ path: `/low-level-design?view=${v}`, area: '#lld-demo' })),
    ...PATTERNS.slice(1).map(p => ({ path: `/design-patterns?p=${p}`, area: 'app-pattern-demo' })),
  ];
  for (const { path, area } of demos) {
    await app.open(path);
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
    expect(app.errors, path).toEqual([]);
  }
});
