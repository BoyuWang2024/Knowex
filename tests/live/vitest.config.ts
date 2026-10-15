/** Opt-in external-service checks; never included in the offline unit suite.
 * These tests reuse CLI-managed login and send only fixed synthetic prompts. */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['tests/live/*.live.ts'], testTimeout: 120_000, hookTimeout: 30_000, maxWorkers: 1 }
})
