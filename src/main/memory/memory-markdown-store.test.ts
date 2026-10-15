/** Verifies the backend Memory store writes canonical Markdown before touching derived indexes. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it, vi } from 'vitest'
import { AtomicMarkdownEditor } from './atomic-markdown-editor'
import { parseFactsFence, renderFactsFence } from './facts-fence'
import type { MemoryIndexPort } from './memory-index'
import { MemoryMarkdownStore } from './memory-markdown-store'
import { MemoryScopeRouter } from './memory-scope-router'

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-memory-store-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function makeStore(root: string, index?: MemoryIndexPort): MemoryMarkdownStore {
  return new MemoryMarkdownStore({
    router: new MemoryScopeRouter({
      repository: {
        getWorkspaceIdentity: async () => ({ workspacePath: root, workspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' }),
        getDocument: async id => ({ id, title: 'Memory fixture', sourcePath: join(root, 'fixture.pdf'), kind: 'pdf' } as never),
        getRegion: async id => ({ note: { id }, asset: { anchor: { documentId: 'doc-1', pageOrSlide: 1 } } } as never)
      },
      profileRoot: join(root, 'profile'),
      brainId: 'brain_123e4567-e89b-12d3-a456-426614174000'
    }),
    editor: new AtomicMarkdownEditor(),
    index,
    now: () => '2026-08-15T00:00:00.000Z'
  })
}

describe('MemoryMarkdownStore', () => {
  it('does not recreate corrected or forgotten claims during automatic writes, while preserving separate evidence and new facts', async () => {
    await withTempDir(async root => {
      const store = makeStore(root)
      const input = { layer: 'research' as const, documentId: 'doc-1', regionId: 'note-1', claim: 'Original claim.', kind: 'fact' as const, provenance: { type: 'automatic_extraction' as const, evidenceSha256: 'a'.repeat(64) } }
      const initial = await store.remember(input)
      await store.correct({ factId: initial.factId, claim: 'Intermediate correction.', reason: 'First correction.' })
      await store.correct({ factId: initial.factId, claim: 'Final correction.', reason: 'Second correction.' })
      await store.updateNotability({ factId: initial.factId, notability: 'high' })
      const reopened = makeStore(root)
      for (const claim of ['  ORIGINAL   CLAIM. ', 'Intermediate correction.']) {
        const retried = await reopened.remember({ ...input, claim })
        expect(retried.factId).toBe(initial.factId)
        expect(retried).toMatchObject({ deduplicated: true, fact: { claim: 'Final correction.', evidenceLevel: 'user_assertion' } })
      }
      expect(await store.scan()).toHaveLength(1)
      await store.forget({ factId: initial.factId, reason: 'No longer useful.' })
      const forgotten = await store.remember({ ...input, claim: 'Final correction.' })
      expect(forgotten).toMatchObject({ factId: initial.factId, deduplicated: true, fact: { state: 'forgotten' } })
      expect((await store.remember({ ...input, regionId: 'note-2' })).factId).not.toBe(initial.factId)
      expect((await store.remember({ ...input, claim: 'An additional fact in the same note.' })).factId).not.toBe(initial.factId)
      // Explicit manual re-entry remains a user choice, independent of extraction.
      expect((await store.remember({ ...input, provenance: { ...input.provenance, type: 'manual' } })).factId).not.toBe(initial.factId)
      expect(await store.scan()).toHaveLength(4)
    })
  })

  it.each(['remember', 'correct', 'purge'] as const)('refuses %s when another canonical row is invalid, preserving the complete file', async action => {
    await withTempDir(async root => {
      const upsertFact = vi.fn(), deleteFact = vi.fn()
      const store = makeStore(root, { upsertFact, deleteFact })
      const initial = await store.remember({ layer: 'workspace', claim: 'Valid original fact.', kind: 'fact' })
      const path = join(root, 'memory', 'workspace.md')
      const [valid] = parseFactsFence(await readFile(path, 'utf8')).facts
      const damaged = '# User-authored notes must remain.\n' + renderFactsFence([valid, { ...valid, id: 'mem_123e4567-e89b-12d3-a456-426614174001', claim: 'Unparseable sibling fact.', state: 'invalid-state' as never }])
      await writeFile(path, damaged, 'utf8')
      upsertFact.mockClear(); deleteFact.mockClear()
      const change = () => action === 'remember' ? store.remember({ layer: 'workspace', claim: 'New fact.', kind: 'fact' })
        : action === 'correct' ? store.correct({ factId: initial.factId, claim: 'Changed.', reason: 'Fixture correction.' })
        : store.purge({ factId: initial.factId, confirm: true })
      await expect(change()).rejects.toThrow(/invalid|repair/i)
      expect(await readFile(path, 'utf8')).toBe(damaged)
      expect(upsertFact).not.toHaveBeenCalled(); expect(deleteFact).not.toHaveBeenCalled()
      await writeFile(path, '# Repaired notes.\n' + renderFactsFence([valid]), 'utf8')
      await expect(change()).resolves.toMatchObject({ status: 'committed' })
      expect(parseFactsFence(await readFile(path, 'utf8')).diagnostics).toEqual([])
    })
  })

  it('replaces the last fact with an empty projection using its known source identity', async () => {
    await withTempDir(async root => {
      const replaceFileProjection = vi.fn(async () => {})
      const store = makeStore(root, { replaceFileProjection, upsertFact: vi.fn(), deleteFact: vi.fn() })
      const result = await store.remember({ layer: 'workspace', claim: 'Last fact in this source.', kind: 'fact' })
      await store.purge({ factId: result.factId, confirm: true })
      expect(replaceFileProjection).toHaveBeenCalledTimes(2)
      expect(replaceFileProjection).toHaveBeenLastCalledWith(expect.objectContaining({ sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', facts: [], snippets: [] }))
      expect(parseFactsFence(await readFile(join(root, 'memory', 'workspace.md'), 'utf8')).facts).toEqual([])
    })
  })

  it('reports committed Markdown as pending when full-file projection fails', async () => {
    await withTempDir(async (root) => {
      const store = makeStore(root, {
        upsertFact: vi.fn(), deleteFact: vi.fn(),
        replaceFileProjection: async () => { throw new Error('derived database unavailable') }
      })
      const result = await store.remember({ layer: 'workspace', claim: 'Canonical fact remains saved.', kind: 'fact' })
      expect(result.status).toBe('pending_reconcile')
      expect(await store.getFact({ factId: result.factId })).toMatchObject({ claim: 'Canonical fact remains saved.' })
      const corrected = await store.correct({ factId: result.factId, claim: 'Canonical correction remains saved.', reason: 'Correct the test claim.' })
      expect(corrected.status).toBe('pending_reconcile')
      expect(parseFactsFence(await readFile(join(root, 'memory', 'workspace.md'), 'utf8')).facts[0].claim).toBe('Canonical correction remains saved.')
    })
  })

  it('commits Remember to canonical Markdown before derived indexing', async () => {
    await withTempDir(async (root) => {
      const upsertFact = vi.fn(async () => undefined)
      const store = makeStore(root, { upsertFact, deleteFact: vi.fn() })
      const result = await store.remember({
        layer: 'profile',
        claim: 'User prefers Chinese answers.',
        kind: 'preference',
        provenance: { type: 'manual', evidenceSha256: 'a'.repeat(64) }
      })
      expect(result.status).toBe('committed')
      expect(upsertFact).toHaveBeenCalledOnce()
      const markdown = await readFile(join(root, 'profile', 'memory', 'profile.md'), 'utf8')
      expect(markdown).toContain('User prefers Chinese answers.')
      expect(parseFactsFence(markdown).facts[0].id).toBe(result.factId)
    })
  })

  it('returns pending_reconcile when the derived index fails after Markdown commit', async () => {
    await withTempDir(async (root) => {
      const store = makeStore(root, {
        upsertFact: vi.fn(async () => { throw new Error('index unavailable') }),
        deleteFact: vi.fn()
      })
      const result = await store.remember({
        layer: 'workspace',
        claim: 'Project decision survives index failure.',
        kind: 'fact',
        provenance: { type: 'manual', evidenceSha256: 'b'.repeat(64) }
      })
      expect(result.status).toBe('pending_reconcile')
      const markdown = await readFile(join(root, 'memory', 'workspace.md'), 'utf8')
      expect(markdown).toContain('Project decision survives index failure.')
    })
  })

  it('corrects, updates notability, forgets, purges, and scans Markdown facts', async () => {
    await withTempDir(async (root) => {
      const store = makeStore(root)
      const remembered = await store.remember({
        layer: 'profile',
        claim: 'Original claim.',
        kind: 'belief',
        provenance: { type: 'manual', evidenceSha256: 'c'.repeat(64) }
      })
      await store.correct({ factId: remembered.factId, claim: 'Corrected claim.', reason: 'User correction' })
      await store.updateNotability({ factId: remembered.factId, notability: 'low' })
      await store.forget({ factId: remembered.factId, reason: 'No longer true' })
      const forgotten = await store.getFact({ factId: remembered.factId })
      expect(forgotten?.claim).toBe('Corrected claim.')
      expect(forgotten?.notability).toBe('low')
      expect(forgotten?.state).toBe('forgotten')
      expect(await store.scan()).toHaveLength(1)
      await store.purge({ factId: remembered.factId, confirm: true })
      expect(await store.getFact({ factId: remembered.factId })).toBeUndefined()
    })
  })
})
