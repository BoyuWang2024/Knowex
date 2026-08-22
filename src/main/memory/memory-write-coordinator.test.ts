/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { AtomicMarkdownEditor } from './atomic-markdown-editor'
import { MemoryWriteCoordinator } from './memory-write-coordinator'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-write-coordinator-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('MemoryWriteCoordinator', () => {
  it('serializes ownership for the same file lock', async () => {
    await withTempDir(async (root) => {
      const coordinator = new MemoryWriteCoordinator({ root })
      const events: string[] = []
      await Promise.all([
        coordinator.withFileLock([join(root, 'a.md')], async () => {
          events.push('a:start')
          await new Promise((resolve) => setTimeout(resolve, 25))
          events.push('a:end')
        }),
        coordinator.withFileLock([join(root, 'a.md')], async () => {
          events.push('b:start')
          events.push('b:end')
        })
      ])
      expect(events).toEqual(['a:start', 'a:end', 'b:start', 'b:end'])
    })
  })

  it('takes over stale locks conservatively', async () => {
    await withTempDir(async (root) => {
      const coordinator = new MemoryWriteCoordinator({ root, staleMs: 1, retryMs: 1 })
      const lockPath = await coordinator.lockPathFor(join(root, 'stale.md'))
      await writeFile(lockPath, JSON.stringify({
        ownerId: 'dead-owner',
        pid: 0,
        createdAt: '2000-01-01T00:00:00.000Z',
        heartbeatAt: '2000-01-01T00:00:00.000Z',
        pathsHash: 'stale'
      }), 'utf8')
      await expect(coordinator.withFileLock([join(root, 'stale.md')], async () => 'ok')).resolves.toBe('ok')
    })
  })

  it('sorts multi-path locks to avoid deadlocks', async () => {
    await withTempDir(async (root) => {
      const coordinator = new MemoryWriteCoordinator({ root })
      await Promise.all([
        coordinator.withFileLock([join(root, 'b.md'), join(root, 'a.md')], async () => 'first'),
        coordinator.withFileLock([join(root, 'a.md'), join(root, 'b.md')], async () => 'second')
      ])
    })
  })

  it('keeps lock files metadata-only', async () => {
    await withTempDir(async (root) => {
      const coordinator = new MemoryWriteCoordinator({ root })
      const target = join(root, 'private.md')
      await coordinator.withFileLock([target], async () => {
        const contents = await readFile(await coordinator.lockPathFor(target), 'utf8')
        expect(contents).not.toContain('secret markdown')
        expect(contents).toContain('ownerId')
      })
    })
  })

  it('can wrap AtomicMarkdownEditor updates', async () => {
    await withTempDir(async (root) => {
      const targetPath = join(root, 'note.md')
      const editor = new AtomicMarkdownEditor(new MemoryWriteCoordinator({ root }))
      await Promise.all([
        editor.update({ root, targetPath, transform: (current) => `${current}x` }),
        editor.update({ root, targetPath, transform: (current) => `${current}y` })
      ])
      expect(await readFile(targetPath, 'utf8')).toHaveLength(2)
    })
  })
})
