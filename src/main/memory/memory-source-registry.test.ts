/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { MemorySourceRegistry } from './memory-source-registry'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-source-registry-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('MemorySourceRegistry', () => {
  it('stores confined roots and relative paths for profile/workspace/document sources', async () => {
    await withTempDir(async (root) => {
      const registry = new MemorySourceRegistry()
      await registry.register({ sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', root, filePath: join(root, 'memory', 'workspace.md'), kind: 'workspace' })
      expect(registry.list()[0]).toMatchObject({ relativePath: 'memory/workspace.md', kind: 'workspace' })
    })
  })

  it('rejects source files outside their root', async () => {
    await withTempDir(async (root) => {
      const outside = await mkdtemp(join(tmpdir(), 'knowex-source-outside-'))
      try {
        const registry = new MemorySourceRegistry()
        await expect(registry.register({ sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', root, filePath: join(outside, 'memory.md'), kind: 'workspace' })).rejects.toThrow('outside')
      } finally {
        await rm(outside, { recursive: true, force: true })
      }
    })
  })
})
