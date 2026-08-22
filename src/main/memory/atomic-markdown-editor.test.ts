/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { AtomicMarkdownEditor, sha256Text } from './atomic-markdown-editor'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-atomic-editor-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('AtomicMarkdownEditor', () => {
  it('commits a complete Markdown update and reports hashes', async () => {
    await withTempDir(async (root) => {
      const targetPath = join(root, 'notes', 'memory.md')
      const editor = new AtomicMarkdownEditor()
      const result = await editor.update({
        root,
        targetPath,
        transform: (current) => `${current}# Memory\n`
      })
      expect(await readFile(targetPath, 'utf8')).toBe('# Memory\n')
      expect(result.previousSha256).toBe(sha256Text(''))
      expect(result.nextSha256).toBe(sha256Text('# Memory\n'))
      expect(result.committed).toBe(true)
    })
  })

  it('rejects external edits before commit instead of overwriting them', async () => {
    await withTempDir(async (root) => {
      const targetPath = join(root, 'note.md')
      await writeFile(targetPath, 'original', 'utf8')
      const editor = new AtomicMarkdownEditor()
      await expect(editor.update({
        root,
        targetPath,
        transform: () => 'ours',
        beforeCommit: async () => {
          await writeFile(targetPath, 'external', 'utf8')
        }
      })).rejects.toThrow('changed')
      expect(await readFile(targetPath, 'utf8')).toBe('external')
    })
  })

  it('leaves the original file intact after a failure injection', async () => {
    await withTempDir(async (root) => {
      const targetPath = join(root, 'note.md')
      await writeFile(targetPath, 'stable', 'utf8')
      const editor = new AtomicMarkdownEditor()
      await expect(editor.update({
        root,
        targetPath,
        transform: () => 'new content',
        afterTempWrite: async () => {
          throw new Error('injected failure')
        }
      })).rejects.toThrow('injected failure')
      expect(await readFile(targetPath, 'utf8')).toBe('stable')
    })
  })

  it('serializes updates for the same real path', async () => {
    await withTempDir(async (root) => {
      const targetPath = join(root, 'note.md')
      await writeFile(targetPath, '', 'utf8')
      const editor = new AtomicMarkdownEditor()
      await Promise.all([
        editor.update({ root, targetPath, transform: (current) => `${current}a` }),
        editor.update({ root, targetPath, transform: (current) => `${current}b` }),
        editor.update({ root, targetPath, transform: (current) => `${current}c` })
      ])
      expect(await readFile(targetPath, 'utf8')).toHaveLength(3)
    })
  })

  it('recovers intent metadata without exposing Markdown contents', async () => {
    await withTempDir(async (root) => {
      const targetPath = join(root, 'note.md')
      await writeFile(targetPath, 'stable', 'utf8')
      const editor = new AtomicMarkdownEditor()
      await expect(editor.update({
        root,
        targetPath,
        transform: () => 'secret markdown content',
        afterTempWrite: async () => {
          throw new Error('injected failure')
        }
      })).rejects.toThrow()
      const recoveries = await editor.recover(root)
      expect(recoveries).toHaveLength(1)
      expect(JSON.stringify(recoveries)).not.toContain('secret markdown content')
      expect(recoveries[0]).toMatchObject({ state: 'pending' })
    })
  })
})
