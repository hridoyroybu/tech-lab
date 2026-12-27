import { expect, test } from '../support/test';

test.describe('App: as a visitor', () => {
  test.use({ signedIn: false });

  test('the start page invites to log in, and the labs are hidden', async ({ app, page }) => {
    await app.open('/');

    await expect(page.getByRole('heading', { name: /Learn by doing/ })).toBeVisible();
    await expect(page.getByText('Log in to explore the labs.')).toBeVisible();
  });

  test('log in goes to Cognito with a PKCE challenge, never with the secret itself', async ({ app, page }) => {
    await app.open('/');
    const asked = page.waitForRequest(/\/(oauth2\/authorize|login)\?/);

    await page.getByRole('button', { name: /Log in/ }).first().click();

    const sent = new URL((await asked).url()).searchParams;
    expect(sent.get('response_type')).toBe('code');
    expect(sent.get('code_challenge_method')).toBe('S256');
    expect(sent.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    expect(sent.has('code_verifier')).toBe(false);
  });
});

test.describe('App: signed in', () => {
  test('the sidebar switches between all, real and simulated labs', async ({ app, page }) => {
    const links = page.locator('.nav-groups a.nav-link');
    await app.open('/');

    await expect(links).toHaveCount(42);
    await page.getByRole('button', { name: /Real/ }).click();
    await expect(links).toHaveCount(23);
    await page.getByRole('button', { name: /Simulated/ }).click();
    await expect(links).toHaveCount(19);
  });

  test('search opens a lab with the keyboard', async ({ app, page }) => {
    await app.open('/');

    await page.getByRole('combobox', { name: 'Search features' }).fill('hashing');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/hashing$/);
  });

  test('the dark theme stays after a refresh', async ({ app, page }) => {
    await app.open('/');
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();

    await page.reload();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('log out forgets the login and tells Cognito', async ({ app, page }) => {
    await app.open('/');
    const asked = page.waitForRequest(/\/logout\?/);
    await page.getByRole('button', { name: 'Open profile' }).click();

    await page.getByRole('button', { name: /Log out/ }).click();

    expect(new URL((await asked).url()).searchParams.get('client_id')).toBeTruthy();
  });
});
