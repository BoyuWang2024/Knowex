/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openPglite } from './pglite-runtime'
import { MEMORY_INDEX_SCHEMA_VERSION, installMemoryIndexSchema } from './memory-index-schema'

async function withDb<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-memory-index-schema-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('Memory index schema', () => {
  it('bootstraps all disposable projection tables with a version marker', async () => {
    await withDb(async (dir) => {
      const db = await openPglite(dir)
      try {
        await installMemoryIndexSchema(db)
        const version = await db.query<{ value: string }>("SELECT value FROM memory_metadata WHERE key = 'schema_version'")
        expect(version.rows).toEqual([{ value: String(MEMORY_INDEX_SCHEMA_VERSION) }])
        const tables = await db.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'memory_%' ORDER BY table_name")
        expect(tables.rows.map((row) => row.table_name)).toEqual(expect.arrayContaining([
          'memory_aliases',
          'memory_diagnostics',
          'memory_entities',
          'memory_facts',
          'memory_files',
          'memory_jobs',
          'memory_metadata',
          'memory_rebuilds',
          'memory_snippets',
          'memory_sources'
        ]))
        const columns = await db.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_name = 'memory_jobs'")
        const names = columns.rows.map((row) => row.column_name).join(' ')
        expect(names).toContain('document_id')
        expect(names).toContain('content_hash')
        expect(names).not.toMatch(/source_text|prompt_text|provider_output|output_text|api_key|credential|secret|full_error/i)
      } finally {
        await db.close()
      }
    })
  }, 60_000)
})
