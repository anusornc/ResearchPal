import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4187'
const start = 'node --experimental-strip-types --import ./tests/e2e/fixture-provider.ts server/main.ts'
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL,
    viewport: { width: 1440, height: 960 },
    acceptDownloads: true,
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
  webServer: [
    { command: start, env: { PORT: '4187' }, url: baseURL, reuseExistingServer: false },
    { command: start + ' --dev', env: { PORT: '4188' }, url: 'http://127.0.0.1:4188', reuseExistingServer: false },
  ],
})
