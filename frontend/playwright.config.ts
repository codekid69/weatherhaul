import { defineConfig, devices } from '@playwright/test'

/** Runs against a live app: `npm run e2e`, or `BASE_URL=https://... npm run e2e`. */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 60_000 },
  workers: 1, // be gentle with the free routing and weather services
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
})
