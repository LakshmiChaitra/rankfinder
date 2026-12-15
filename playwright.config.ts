import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45000,
  workers: 1,
  use: {baseURL:'http://127.0.0.1:4185', headless:true, channel:process.env.PLAYWRIGHT_CHANNEL || undefined},
  webServer: {command:'node tests/e2e/serve.mjs',url:'http://127.0.0.1:4185/login',timeout:45000},
});
