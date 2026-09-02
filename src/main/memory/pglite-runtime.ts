/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { mkdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'

export interface PgliteSmokeResult {
  ok: true
}

export async function openPglite(dataDir: string): Promise<PGlite> {
  await mkdir(dataDir, { recursive: true })
  const db = await PGlite.create(dataDir, { extensions: { pg_trgm } })
  await db.query('CREATE EXTENSION IF NOT EXISTS pg_trgm')
  return db
}

export async function runPgliteSmoke(dataDir: string): Promise<PgliteSmokeResult> {
  const db = await openPglite(dataDir)
  try {
    await db.query('CREATE TABLE IF NOT EXISTS knowex_pglite_smoke (id text PRIMARY KEY, value text NOT NULL)')
    await db.query("INSERT INTO knowex_pglite_smoke (id, value) VALUES ('runtime', 'ok') ON CONFLICT (id) DO UPDATE SET value = excluded.value")
    const persisted = await db.query<{ value: string }>("SELECT value FROM knowex_pglite_smoke WHERE id = 'runtime'")
    const trgm = await db.query<{ similar: boolean }>("SELECT similarity('memory', 'memo') > 0 AS similar")
    if (persisted.rows[0]?.value !== 'ok' || trgm.rows[0]?.similar !== true) {
      throw new Error('PGlite smoke test did not return the expected persisted row or pg_trgm result.')
    }
    return { ok: true }
  } finally {
    await db.close()
  }
}
