import { defineConfig } from '@playwright/test';

// Tests run against the test build (dist-test/, `npm run build:test`), served by e2e/serve.cjs on port 8304.
// It is the production app plus the deterministic session states the visual tests open with `?state=…`.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:8304', viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, acceptDownloads: true },
  expect: { toHaveScreenshot: { animations: 'disabled', caret: 'hide' } },
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  webServer: {
    command: 'npm run build:test && node e2e/serve.cjs 8304 dist-test',
    url: 'http://127.0.0.1:8304/',
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
