/** Exercises the backend Memory protocol facade without AI, IPC, renderer, or Video dependencies. */
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { AtomicMarkdownEditor } from './atomic-markdown-editor'
import { MemoryMarkdownStore } from './memory-markdown-store'
import { MemoryProtocolService } from './memory-protocol-service'
import { MemoryScopeRouter } from './memory-scope-router'

async function withService<T>(fn: (service: MemoryProtocolService) => Promise<T>): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), 'knowex-memory-protocol-'))
  try {
    const store = new MemoryMarkdownStore({
      router: new MemoryScopeRouter({
        repository: {
          getWorkspaceIdentity: async () => ({ workspacePath: root, workspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' })
        },
        profileRoot: join(root, 'profile'),
        brainId: 'brain_123e4567-e89b-12d3-a456-426614174000'
      }),
      editor: new AtomicMarkdownEditor(),
      idFactory: () => `mem_${crypto.randomUUID()}`,
      now: () => '2026-08-15T00:00:00.000Z'
    })
    return await fn(new MemoryProtocolService(store, { getSettings: async () => ({ enabled: true }) } as never))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe('MemoryProtocolService', () => {
  it('resolves a saved fact to its scoped canonical file for main-process reveal', async () => {
    await withService(async service => {
      const saved = await service.remember({ layer: 'profile', claim: 'Locate this saved source.', kind: 'fact' })
      const source = await service.revealSource({ factId: saved.factId })
      expect(source).toMatchObject({ layer: 'profile', factId: saved.factId })
      expect(await readFile((source as { filePath: string }).filePath, 'utf8')).toContain('Locate this saved source.')
    })
  })
  it('performs explicit Remember without any AI dependency', async () => {
    await withService(async (service) => {
      const result = await service.remember({
        layer: 'profile',
        claim: 'User prefers Chinese.',
        kind: 'preference',
        provenance: { type: 'manual', evidenceSha256: 'a'.repeat(64) }
      })
      expect(result.status).toBe('committed')
      await expect(service.getFact({ factId: result.factId })).resolves.toMatchObject({ claim: 'User prefers Chinese.' })
    })
  })

  it('deduplicates exact active claims and supports correction/notability/forget/purge', async () => {
    await withService(async (service) => {
      const first = await service.remember({
        layer: 'profile',
        claim: 'Duplicate claim.',
        kind: 'fact',
        provenance: { type: 'manual', evidenceSha256: 'b'.repeat(64) }
      })
      const duplicate = await service.remember({
        layer: 'profile',
        claim: 'Duplicate claim.',
        kind: 'fact',
        provenance: { type: 'manual', evidenceSha256: 'b'.repeat(64) }
      })
      expect(duplicate.factId).toBe(first.factId)
      await service.correct({ factId: first.factId, claim: 'Corrected.', reason: 'User correction' })
      await service.updateNotability({ factId: first.factId, notability: 'low' })
      await service.forget({ factId: first.factId, reason: 'Forget request' })
      expect(await service.getFact({ factId: first.factId })).toMatchObject({ claim: 'Corrected.', notability: 'low', state: 'forgotten' })
      await service.purge({ factId: first.factId, confirm: true })
      await expect(service.getFact({ factId: first.factId })).resolves.toBeUndefined()
    })
  })
})
