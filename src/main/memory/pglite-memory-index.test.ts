/** Real PGlite persistence tests for Memory projections, identity and concurrent
 * writes. No database mock may hide transaction or lifecycle races. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { PgliteMemoryIndex } from './pglite-memory-index'
import { openPglite } from './pglite-runtime'
import { MemoryJobStore } from './memory-job-store'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-pglite-memory-index-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const fact: MemoryFact = {
  id: 'mem_123e4567-e89b-12d3-a456-426614174000',
  layer: 'workspace',
  sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
  claim: 'Transformer attention uses lexical memory.',
  kind: 'fact',
  entitySlugs: ['transformer', 'memory'],
  confidence: 0.9,
  notability: 'high',
  visibility: 'source',
  state: 'active',
  evidenceLevel: 'user_assertion',
  validFrom: '2026-08-15T00:00:00.000Z',
  provenance: {
    type: 'manual',
    sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
    evidenceSha256: 'a'.repeat(64)
  },
  createdAt: '2026-08-15T00:00:00.000Z'
}

describe('PgliteMemoryIndex', () => {
  it('removes deleted fact snippets and entity references while retaining unrelated facts', async () => {
    await withTempDir(async dir => {
      const dataDir = join(dir, 'pglite')
      const index = new PgliteMemoryIndex({ dataDir, brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      const other = { ...fact, id: 'mem_123e4567-e89b-12d3-a456-426614174001', entitySlugs: ['other'] }
      try {
        await index.replaceFileProjection({ sourceId: fact.sourceId, filePath: join(dir, 'memory.md'), fileSha256: 'b'.repeat(64), fenceVersion: 1, facts: [fact, other], snippets: [{ id: 'deleted-snippet', text: 'Deleted fact evidence.', terms: ['deleted'], factId: fact.id }] })
        await index.deleteFact(fact.id)
        expect((await index.listFacts()).map(value => value.id)).toEqual([other.id])
      } finally { await index.close() }
      const db = await openPglite(dataDir)
      try {
        expect((await db.query('SELECT * FROM memory_snippets')).rows).toEqual([])
        expect((await db.query<{ entity_slug: string }>('SELECT entity_slug FROM memory_entities')).rows).toEqual([{ entity_slug: 'other' }])
        expect((await db.query<{ alias: string }>('SELECT alias FROM memory_aliases')).rows).toEqual([{ alias: 'other' }])
      } finally { await db.close() }
    })
  }, 60_000)

  it('deletes only search projections while retaining persisted extraction jobs', async () => {
    await withTempDir(async dir => {
      const options = { dataDir: join(dir, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' }
      const jobs = new MemoryJobStore(options)
      await jobs.enqueue({ sourceId: fact.sourceId, promptVersion: 'v1', signal: { id: 'signal-1', kind: 'annotation', documentId: 'doc-1', regionId: 'note-1', contentHash: 'a'.repeat(64), reasonCode: 'eligible', createdAt: fact.createdAt } })
      await jobs.close()
      const index = new PgliteMemoryIndex(options)
      try { await index.deleteDerivedIndex() } finally { await index.close() }
      try { expect(await jobs.list()).toHaveLength(1) } finally { await jobs.close() }
    })
  }, 60_000)

  it('retains facts and queued work when index and queue share the application database', async () => {
    await withTempDir(async dir => {
      const options = { dataDir: join(dir, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' }
      const index = new PgliteMemoryIndex(options)
      const jobs = new MemoryJobStore(options)
      try {
        await Promise.all([index.initialize(), jobs.initialize()])
        await index.upsertFact(fact)
        await jobs.enqueue({ sourceId: fact.sourceId, promptVersion: 'v1', signal: { id: 'signal-1', kind: 'annotation', documentId: 'doc-1', regionId: 'note-1', contentHash: 'a'.repeat(64), reasonCode: 'eligible', createdAt: fact.createdAt } })
        // Rebuilding a search index must never erase a running or queued job.
        await index.deleteDerivedIndex()
        expect(await jobs.list()).toHaveLength(1)
        await index.upsertFact(fact)
      } finally {
        await jobs.close()
        await index.close()
      }
      const reopenedIndex = new PgliteMemoryIndex(options)
      const reopenedJobs = new MemoryJobStore(options)
      try {
        expect(await reopenedIndex.getFact(fact.id)).toMatchObject({ claim: fact.claim })
        expect(await reopenedJobs.list()).toHaveLength(1)
      } finally {
        await reopenedJobs.close()
        await reopenedIndex.close()
      }
    })
  }, 60_000)

  it('persists snippet identity resolved from the dynamic brain provider', async () => {
    await withTempDir(async (dir) => {
      const dataDir = join(dir, 'pglite')
      const brainId = 'brain_123e4567-e89b-12d3-a456-426614174000'
      const index = new PgliteMemoryIndex({ dataDir, brainId: async () => brainId })
      try {
        await index.replaceFileProjection({ sourceId: fact.sourceId, filePath: join(dir, 'memory.md'), fileSha256: 'b'.repeat(64), fenceVersion: 1, facts: [fact], snippets: [{ id: 'snippet-dynamic', text: 'attention memory', terms: ['attention'], factId: fact.id }] })
      } finally {
        await index.close()
      }
      const db = await openPglite(dataDir)
      try {
        const rows = await db.query<{ brain_id: string }>('SELECT brain_id FROM memory_snippets WHERE snippet_id = $1', ['snippet-dynamic'])
        expect(rows.rows).toEqual([{ brain_id: brainId }])
      } finally {
        await db.close()
      }
    })
  })

  it('preserves independent projections when files are reconciled concurrently', async () => {
    await withTempDir(async (dir) => {
      const index = new PgliteMemoryIndex({ dataDir: join(dir, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      await index.initialize()
      try {
        await Promise.all([1, 2, 3].map((id) => index.replaceFileProjection({
          sourceId: fact.sourceId, filePath: join(dir, `${id}.md`), fileSha256: String(id).repeat(64), fenceVersion: 1,
          facts: [{ ...fact, id: `mem_123e4567-e89b-12d3-a456-42661417400${id}` }], snippets: []
        })))
        expect((await index.listFacts()).map(item => item.id)).toEqual([
          'mem_123e4567-e89b-12d3-a456-426614174001', 'mem_123e4567-e89b-12d3-a456-426614174002', 'mem_123e4567-e89b-12d3-a456-426614174003'
        ])
      } finally {
        await index.close()
      }
    })
  })

  it('transactionally replaces a file projection and stamps freshness metadata', async () => {
    await withTempDir(async (dir) => {
      const index = new PgliteMemoryIndex({ dataDir: join(dir, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      await index.initialize()
      try {
        await index.replaceFileProjection({
          sourceId: fact.sourceId,
          filePath: join(dir, 'memory.md'),
          fileSha256: 'b'.repeat(64),
          fenceVersion: 1,
          facts: [fact],
          snippets: [{ id: 'snippet-1', text: 'attention memory', terms: ['attention', 'memory'], factId: fact.id }]
        })
        expect(await index.getFact(fact.id)).toMatchObject({ id: fact.id, claim: fact.claim })
        expect(await index.isFresh({ factId: fact.id, fileSha256: 'b'.repeat(64) })).toBe(true)
        expect(await index.isFresh({ factId: fact.id, fileSha256: 'c'.repeat(64) })).toBe(false)

        await index.replaceFileProjection({
          sourceId: fact.sourceId,
          filePath: join(dir, 'memory.md'),
          fileSha256: 'c'.repeat(64),
          fenceVersion: 1,
          facts: [],
          snippets: []
        })
        expect(await index.getFact(fact.id)).toBeUndefined()
      } finally {
        await index.close()
      }
    })
  }, 60_000)

  it('can delete and recreate derived data without touching canonical Markdown', async () => {
    await withTempDir(async (dir) => {
      const markdown = join(dir, 'memory.md')
      await writeFile(markdown, 'canonical markdown', 'utf8')
      const index = new PgliteMemoryIndex({ dataDir: join(dir, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      await index.replaceFileProjection({ sourceId: fact.sourceId, filePath: markdown, fileSha256: 'd'.repeat(64), fenceVersion: 1, facts: [fact], snippets: [] })
      expect(await index.listFacts()).toHaveLength(1)
      await index.deleteDerivedIndex()
      expect(await index.listFacts()).toEqual([])
      expect(await readFile(markdown, 'utf8')).toBe('canonical markdown')
      await index.replaceFileProjection({ sourceId: fact.sourceId, filePath: markdown, fileSha256: 'd'.repeat(64), fenceVersion: 1, facts: [fact], snippets: [] })
      expect(await index.listFacts()).toHaveLength(1)
      await index.close()
    })
  }, 60_000)
})
