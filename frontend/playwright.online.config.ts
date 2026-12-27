// Browser tests of the ONLINE version, as visitors of GitHub Pages see it:
// browser-only labs, under /tech-lab/. A release waits for these tests.
//
//   npm run test:online
//   npm run test:online:watch
import { defineConfig } from '@playwright/test';
import { sharedConfig, testServer } from './playwright.shared';

export default defineConfig(sharedConfig('online'), testServer('online-test', 4301, '/tech-lab/'));
