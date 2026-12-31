import { defineConfig } from '@playwright/test'

const port = Number(process.env.E2E_PORT ?? 8797)
/** Point E2E_URL at a server that is already running (with DEMO=1) to skip starting one, or E2E_SERVER at another build than the one in dist/. */
const baseURL = process.env.E2E_URL ?? `http://localhost:${port}`
const server = process.env.E2E_SERVER ?? 'dist/server/index.mjs'

/**
 * These walk through the built app as each kind of person, on one server with the sample societies.
 * They share its data, so they run one after another. Run `npm run build` first.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    // Everybody stands at the gate of the sample society: duty can only start near it.
    permissions: ['geolocation'],
    geolocation: { latitude: 26.8236, longitude: 75.8648 },
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    // As somebody who has asked their phone for less movement. Waiting for every sheet to land doubles the time; E2E_MOTION=1 does it all with movement.
    contextOptions: { reducedMotion: process.env.E2E_MOTION ? 'no-preference' : 'reduce' },
  },
  webServer: process.env.E2E_URL
    ? undefined
    : {
        command: `node --enable-source-maps ${server}`,
        url: `${baseURL}/api/health`,
        timeout: 90_000,
        env: { PORT: String(port), DEMO: '1', DATA_DIR: 'memory:', APP_URL: baseURL, ...(process.env.E2E_DATABASE_URL ? { DATABASE_URL: process.env.E2E_DATABASE_URL } : {}) },
      },
})
