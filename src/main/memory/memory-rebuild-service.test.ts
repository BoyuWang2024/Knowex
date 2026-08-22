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
