import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

if (process.env.SAMPRITI_BROWSER !== 'isolated' || !process.env.SAMPRITI_TEST_PASSWORD ||
    process.env.VITE_USE_EMULATORS !== 'true' || process.env.VITE_FIREBASE_PROJECT_ID !== 'demo-sampriti-local-test')
  throw Error('Use npm run test:browser with isolated emulators');
export default defineConfig({
  testDir: './tests/browser', workers: 1, retries: 0, timeout: 60000,
  expect: { timeout: 15000 }, reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:5198', serviceWorkers: 'block',
    channel: existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe') ? 'msedge' : undefined,
    screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
