import { expect, test } from '../support/test';

test.describe('Online version: only labs that need no backend', () => {
  test('the sidebar lists the browser labs, and the filter is locked', async ({ app, page }) => {
    await app.open('/');

    await expect(page.locator('.nav-groups a.nav-link')).toHaveCount(19);
    await expect(page.locator('.nav-groups')).not.toContainText('DataFlowHub');
    for (const name of ['All', /Real/, /Simulated/]) await expect(page.getByRole('button', { name })).toBeDisabled();
    await expect(page.getByText('Online version: browser-only pages.')).toBeVisible();
  });

  test('a lab that needs the backend says so', async ({ app, page }) => {
    await app.open('/dataflow-hub/jobs');

    await expect(page).toHaveURL(/\/tech-lab\/local-only\?page=%2Fdataflow-hub$/);
    await expect(page.getByRole('heading', { name: 'This lab needs the backend' })).toBeVisible();
  });

  test('search finds browser labs only', async ({ app, page }) => {
    const search = page.getByRole('combobox', { name: 'Search features' });
    await app.open('/');

    await search.fill('dataflow');
    await expect(page.getByText('No features match "dataflow"')).toBeVisible();
    await search.fill('hashing');
    await expect(page.getByRole('option').first()).toContainText('Hashing');
  });

  test('the page never asks for a backend', async ({ app, page }) => {
    const asked: string[] = [];
    page.on('request', r => { if (r.url().includes('localhost:3000')) asked.push(r.url()); });

    for (const path of ['/', '/jwt', '/dev-guide']) await app.open(path);

    expect(asked).toEqual([]);
  });
});

test.describe('Online version: login', () => {
  test.use({ signedIn: false });

  test('trades the code with Cognito itself, and returns to the home page', async ({ app, page }) => {
    const idToken = `h.${btoa(JSON.stringify({ sub: 'u-1', email: 'ada@example.com' }))}.s`;
    let form = new URLSearchParams();
    await page.route('**/oauth2/token', route => {
      form = new URLSearchParams(route.request().postData()!);
      return route.fulfill({ json: { access_token: 'a', id_token: idToken, refresh_token: 'r', expires_in: 3600 }, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.addInitScript(() => sessionStorage.setItem('pkce_verifier', 'verifier-1'));

    await app.open('/callback?code=abc');

    await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
    expect(Object.fromEntries(form)).toMatchObject({ grant_type: 'authorization_code', code: 'abc', code_verifier: 'verifier-1' });
    expect(form.has('client_secret')).toBe(false);
  });
});
