/** Explicit live integration suite. Reuses isolated Electron fixtures while
 * permitting one synthetic request through the user's existing CLI login. */
import { defineConfig } from '@playwright/test'
import base from './playwright.config.mjs'

export default defineConfig({
  ...base,
  testMatch: '**/*.live.mjs',
  timeout: 120_000,
  outputDir: '../../test-results/live-electron',
  reporter: [['list'], ['json', { outputFile: 'test-results/live-electron/results.json' }]]
})
