/** Locks down Memory scope routing so source IDs remain stable and scoped to trusted workspace records. */
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import type { DocumentRecord, RegionRecord, WorkspaceIdentity } from '../../shared/domain/models'
import { MemoryScopeRouter } from './memory-scope-router'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-scope-router-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function document(): DocumentRecord {
  return { id: 'doc-1', title: 'Paper', kind: 'pdf', source: 'local', sourceName: 'paper.pdf', openedAt: '2026-08-15T00:00:00.000Z' }
}

function region(): RegionRecord {
  return {
    asset: {
      id: 'H-1',
      kind: 'highlight',
      selectedText: 'Evidence.',
      anchor: { documentId: 'doc-1', pageOrSlide: 7, rect: { x: 0, y: 0, width: 1, height: 0.1 }, zoomAtCapture: 1 },
      createdAt: '2026-08-15T00:00:00.000Z'
    },
    note: {
      id: 'note-1',
      assetId: 'H-1',
      title: '',
      annotation: '',
      tags: [],
      conversation: [],
      createdAt: '2026-08-15T00:00:00.000Z',
      updatedAt: '2026-08-15T00:00:00.000Z'
    }
  }
}

describe('MemoryScopeRouter', () => {
  it('routes profile and workspace facts to canonical Markdown files', async () => {
    await withTempDir(async (root) => {
      const router = new MemoryScopeRouter({
        repository: {
          getWorkspaceIdentity: async (): Promise<WorkspaceIdentity> => ({ workspacePath: root, workspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' })
        },
        profileRoot: join(root, 'profile'),
        brainId: 'brain_123e4567-e89b-12d3-a456-426614174000'
      })
      await expect(router.resolve({ layer: 'profile' })).resolves.toMatchObject({
        sourceId: 'brain_123e4567-e89b-12d3-a456-426614174000',
        filePath: join(root, 'profile', 'memory', 'profile.md')
      })
      await expect(router.resolve({ layer: 'workspace' })).resolves.toMatchObject({
        sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
        filePath: join(root, 'memory', 'workspace.md')
      })
    })
  })

  it('routes research facts through trusted document and Region records', async () => {
    await withTempDir(async (root) => {
      const doc = document()
      const reg = region()
      const router = new MemoryScopeRouter({
        repository: {
          getWorkspaceIdentity: async (): Promise<WorkspaceIdentity> => ({ workspacePath: root, workspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' }),
          getDocument: async () => doc,
          getRegion: async () => reg
        },
        profileRoot: join(root, 'profile'),
        brainId: 'brain_123e4567-e89b-12d3-a456-426614174000'
      })
      const route = await router.resolve({ layer: 'research', documentId: 'doc-1', regionId: 'note-1' })
      expect(route.filePath).toBe(join(root, 'notes', 'doc-1.md'))
      expect(route.provenance).toMatchObject({ documentId: 'doc-1', regionId: 'note-1', pageOrSlide: 7 })
    })
  })
})
