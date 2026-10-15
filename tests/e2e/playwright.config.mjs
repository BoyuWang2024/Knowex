/** Serial desktop workflow tests use the real built app and isolated data.
 * Native file pickers are supplied fixture paths; IPC and storage remain real. */
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.e2e.mjs',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  outputDir: '../../test-results/electron',
  reporter: [['list'], ['json', { outputFile: 'test-results/electron/results.json' }]]
})
