/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openPglite, runPgliteSmoke } from './pglite-runtime'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-pglite-test-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('PGlite runtime', () => {
  it('persists rows across reopen and loads pg_trgm', async () => {
    await withTempDir(async (dir) => {
      const first = await openPglite(dir)
      await first.query('CREATE TABLE memory_smoke (claim text NOT NULL)')
      await first.query("INSERT INTO memory_smoke (claim) VALUES ('canonical markdown survives')")
      await first.close()

      const reopened = await openPglite(dir)
      const persisted = await reopened.query<{ claim: string }>('SELECT claim FROM memory_smoke')
      const trgm = await reopened.query<{ close: boolean }>("SELECT similarity('memory', 'memo') > 0 AS close")
      await reopened.close()

      expect(persisted.rows).toEqual([{ claim: 'canonical markdown survives' }])
      expect(trgm.rows).toEqual([{ close: true }])
    })
  }, 60_000)

  it('runs a reusable smoke test against a data directory', async () => {
    await withTempDir(async (dir) => {
      await expect(runPgliteSmoke(dir)).resolves.toEqual({ ok: true })
    })
  }, 60_000)
})
