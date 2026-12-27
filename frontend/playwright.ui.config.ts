// Browser tests of the whole app with a FAKE backend: no Docker, no login. Run on every pull request.
//
//   npm run test:ui                   in the background
//   npm run test:ui -- hashing        only tests with "hashing" in their file or name: add -g for names
//   npm run test:watch                in a browser window you can follow
//   npm run test:studio               Playwright's own window: pick tests, go back in time
import { defineConfig } from '@playwright/test';
import { sharedConfig, testServer } from './playwright.shared';

export default defineConfig(sharedConfig('ui'), testServer('ui-test', 4300));
