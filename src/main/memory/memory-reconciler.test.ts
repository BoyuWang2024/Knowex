/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { renderFactsFence } from './facts-fence'
import { MemorySourceRegistry } from './memory-source-registry'
import { MemoryReconciler } from './memory-reconciler'
import { PgliteMemoryIndex } from './pglite-memory-index'
import { projectMemoryMarkdownFile } from './memory-projection'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-reconciler-'))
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
  claim: 'Freshness protects AI context.',
  kind: 'fact',
  entitySlugs: ['freshness'],
  confidence: 1,
  notability: 'high',
  visibility: 'source',
  state: 'active',
  evidenceLevel: 'user_assertion',
  provenance: { type: 'manual', sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', evidenceSha256: 'a'.repeat(64) },
  createdAt: '2026-08-15T00:00:00.000Z'
}

describe('MemoryReconciler', () => {
  it('detects external edits and prevents stale candidates', async () => {
    await withTempDir(async (root) => {
      const filePath = join(root, 'memory.md')
      const markdown = renderFactsFence([fact])
      await writeFile(filePath, markdown, 'utf8')
      const index = new PgliteMemoryIndex({ dataDir: join(root, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      await index.replaceFileProjection(projectMemoryMarkdownFile({ sourceId: fact.sourceId, filePath, markdown }))
      const registry = new MemorySourceRegistry()
      // A registered sibling may be removed after discovery. It must not hide
      // a surviving document's freshness in the same workspace.
      await registry.register({ sourceId: fact.sourceId, root, filePath: join(root, 'not-created.md'), kind: 'workspace' })
      await registry.register({ sourceId: fact.sourceId, root, filePath, kind: 'workspace' })
      const reconciler = new MemoryReconciler({ registry, index })

      expect(await reconciler.isFresh({ factId: fact.id })).toBe(true)
      await writeFile(filePath, markdown.replace('Freshness protects', 'External edit protects'), 'utf8')
      expect(await reconciler.isFresh({ factId: fact.id })).toBe(false)
    })
  }, 60_000)

  it('reports missing files and structural fence errors without rewriting Markdown', async () => {
    await withTempDir(async (root) => {
      const filePath = join(root, 'memory.md')
      await writeFile(filePath, '<!-- KNOWEX:MEMORY:FACTS:START v=2 -->\n| id |\n|---|\n<!-- KNOWEX:MEMORY:FACTS:END -->', 'utf8')
      const registry = new MemorySourceRegistry()
      await registry.register({ sourceId: fact.sourceId, root, filePath, kind: 'workspace' })
      const index = new PgliteMemoryIndex({ dataDir: join(root, 'pglite'), brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' })
      const reconciler = new MemoryReconciler({ registry, index })
      const result = await reconciler.reconcileFile(filePath)
      expect(result.status).toBe('structural_error')
      expect(result.diagnostics[0].code).toBe('structural_error')
      await rm(filePath, { force: true })
      expect(await reconciler.isFresh({ factId: fact.id })).toBe(false)
    })
  }, 60_000)
})
