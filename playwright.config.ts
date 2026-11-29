import { defineConfig } from '@playwright/test';

// Tests launch their own chromium instance and open the built dist artifact via file://;
// no dev server, no baseURL, and no other browser projects are configured.
export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: false,
    retries: 0,
    reporter: 'list',
});
