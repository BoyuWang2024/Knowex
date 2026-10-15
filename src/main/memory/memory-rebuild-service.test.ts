/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { renderFactsFence } from './facts-fence'
import { MemorySourceRegistry } from './memory-source-registry'
import { PgliteMemoryIndex } from './pglite-memory-index'
import { MemoryRebuildService } from './memory-rebuild-service'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-rebuild-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function fact(claim: string): MemoryFact {
  return {
    id: 'mem_123e4567-e89b-12d3-a456-426614174000',
    layer: 'workspace',
    sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
    claim,
    kind: 'fact',
    entitySlugs: ['rebuild'],
    confidence: 1,
    notability: 'high',
    visibility: 'source',
    state: 'active',
    evidenceLevel: 'user_assertion',
    provenance: { type: 'manual', sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', evidenceSha256: 'a'.repeat(64) },
    createdAt: '2026-08-15T00:00:00.000Z'
  }
}

describe('MemoryRebuildService', () => {
  it('clears missing and unregistered stale files only in the active scope, preserving other workspaces', async () => {
    await withTempDir(async root => {
      const existing = fact('Removed source must not survive a rebuild.')
      const other = { ...fact('Other workspace remains cached.'), id: 'mem_123e4567-e89b-12d3-a456-426614174001', sourceId: 'ws_223e4567-e89b-12d3-a456-426614174000' }
      const index = new PgliteMemoryIndex({ dataDir: join(root, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      try {
        await index.upsertFact(existing); await index.upsertFact(other)
        const registry = new MemorySourceRegistry()
        registry.setActiveScopes([{ sourceId: existing.sourceId, root }])
        const service = new MemoryRebuildService({ registry, index })
        expect(await service.rebuild('empty-after-restart')).toMatchObject({ status: 'completed', projectedFiles: 0 })
        expect((await index.listFacts()).map(item => item.id)).toEqual([other.id])
        await index.upsertFact(existing)
        await registry.register({ sourceId: existing.sourceId, root, filePath: join(root, 'externally-removed.md'), kind: 'workspace' })
        expect(await service.rebuild('missing-file')).toMatchObject({ status: 'completed', diagnostics: [expect.objectContaining({ code: 'missing_file' })] })
        expect((await index.listFacts()).map(item => item.id)).toEqual([other.id])
      } finally { await index.close() }
    })
  }, 60_000)

  it('rolls back all projections if one rebuilt file conflicts, and does not publish invalid rows', async () => {
    await withTempDir(async root => {
      const firstPath = join(root, 'first.md'), secondPath = join(root, 'second.md')
      const original = fact('Previous complete generation.')
      const registry = new MemorySourceRegistry()
      await registry.register({ sourceId: original.sourceId, root, filePath: firstPath, kind: 'workspace' })
      const index = new PgliteMemoryIndex({ dataDir: join(root, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      const service = new MemoryRebuildService({ registry, index })
      try {
        await writeFile(firstPath, renderFactsFence([original]), 'utf8'); await service.rebuild('initial')
        await writeFile(firstPath, renderFactsFence([fact('New partial generation.')]), 'utf8')
        await writeFile(secondPath, renderFactsFence([fact('Duplicate id in a second file.')]), 'utf8')
        await registry.register({ sourceId: original.sourceId, root, filePath: secondPath, kind: 'research' })
        expect(await service.rebuild('conflict')).toMatchObject({ status: 'failed' })
        expect((await index.listFacts()).map(item => item.claim)).toEqual([original.claim])
        await rm(secondPath)
        await writeFile(firstPath, renderFactsFence([original]).replace('active', 'invalid-state'), 'utf8')
        expect(await service.rebuild('invalid-row')).toMatchObject({ status: 'failed', diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'invalid_row' })]) })
        expect((await index.listFacts()).map(item => item.claim)).toEqual([original.claim])
      } finally { await index.close() }
    })
  }, 60_000)

  it('rebuilds derived PGLite data from registered Markdown sources', async () => {
    await withTempDir(async (root) => {
      const filePath = join(root, 'memory.md')
      await writeFile(filePath, renderFactsFence([fact('Rebuild restores recall.')]), 'utf8')
      const registry = new MemorySourceRegistry()
      await registry.register({ sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', root, filePath, kind: 'workspace' })
      const index = new PgliteMemoryIndex({ dataDir: join(root, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      const service = new MemoryRebuildService({ registry, index })
      await expect(service.rebuild('test')).resolves.toMatchObject({ status: 'completed', projectedFiles: 1 })
      expect((await index.listFacts()).map((item) => item.claim)).toEqual(['Rebuild restores recall.'])
    })
  }, 60_000)

  it('leaves previous derived data active when a rebuild sees a structural error', async () => {
    await withTempDir(async (root) => {
      const filePath = join(root, 'memory.md')
      await writeFile(filePath, renderFactsFence([fact('Previous generation.')]), 'utf8')
      const registry = new MemorySourceRegistry()
      await registry.register({ sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', root, filePath, kind: 'workspace' })
      const index = new PgliteMemoryIndex({ dataDir: join(root, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      const service = new MemoryRebuildService({ registry, index })
      await service.rebuild('initial')
      await writeFile(filePath, '<!-- KNOWEX:MEMORY:FACTS:START v=2 -->\n| id |\n|---|\n<!-- KNOWEX:MEMORY:FACTS:END -->', 'utf8')
      await expect(service.rebuild('bad')).resolves.toMatchObject({ status: 'failed' })
      expect((await index.listFacts()).map((item) => item.claim)).toEqual(['Previous generation.'])
    })
  }, 60_000)
})
