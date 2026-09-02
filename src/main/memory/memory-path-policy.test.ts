/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { assertPathInsideRoot, resolvePathInsideRoot } from './memory-path-policy'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-path-policy-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('memory path policy', () => {
  it('resolves existing and not-yet-created files inside the allowed root', async () => {
    await withTempDir(async (root) => {
      await mkdir(join(root, 'notes'), { recursive: true })
      const target = join(root, 'notes', 'memory.md')
      const resolved = await resolvePathInsideRoot({ root, targetPath: target })
      expect(resolved.rootRealPath).toBeTruthy()
      expect(resolved.targetPath).toBe(target)
      expect(resolved.relativePath).toBe('notes/memory.md')
    })
  })

  it('rejects traversal and paths outside the root', async () => {
    await withTempDir(async (root) => {
      const outside = await mkdtemp(join(tmpdir(), 'knowex-outside-'))
      try {
        await writeFile(join(outside, 'secret.md'), 'secret')
        await expect(resolvePathInsideRoot({ root, targetPath: join(root, '..', 'secret.md') })).rejects.toThrow('outside')
        await expect(resolvePathInsideRoot({ root, targetPath: join(outside, 'secret.md') })).rejects.toThrow('outside')
        expect(() => assertPathInsideRoot({ rootRealPath: root, targetRealPath: join(outside, 'secret.md') })).toThrow('outside')
      } finally {
        await rm(outside, { recursive: true, force: true })
      }
    })
  })
})
