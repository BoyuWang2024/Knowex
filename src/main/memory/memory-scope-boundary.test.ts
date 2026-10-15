/** Real Markdown regressions for workspace switching, scoped dedup and consent. */
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, expect, it } from 'vitest'
import { AtomicMarkdownEditor } from './atomic-markdown-editor'
import { MemoryMarkdownStore } from './memory-markdown-store'
import { MemoryProtocolService } from './memory-protocol-service'
import { MemoryScopeRouter } from './memory-scope-router'
import { MemorySourceRegistry } from './memory-source-registry'
import { MemorySourceDiscoveryService } from './memory-source-discovery'

const roots: string[] = []
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'knowex-memory-scope-')); roots.push(root)
  const profileRoot = join(root, 'profile'); await mkdir(profileRoot)
  for (const name of ['a', 'b']) await mkdir(join(root, name))
  let workspace = 'a'; let enabled = true
  const repository = {
    getWorkspaceIdentity: async () => ({ workspacePath: join(root, workspace), workspaceId: `ws_123e4567-e89b-12d3-a456-42661417400${workspace === 'a' ? '1' : '2'}` }),
    listDocuments: async () => [],
    getDocument: async (id: string) => ({ id, title: id, kind: 'pdf' as const, source: 'local' as const, sourceName: id + '.pdf', openedAt: '2026-01-01T00:00:00Z' })
  }
  const sourceRegistry = new MemorySourceRegistry()
  const options = { repository, profileRoot, brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' }
  const store = new MemoryMarkdownStore({ router: new MemoryScopeRouter(options), sourceRegistry, editor: new AtomicMarkdownEditor() })
  const discovery = new MemorySourceDiscoveryService({ ...options, registry: sourceRegistry })
  const service = new MemoryProtocolService(store, { getSettings: async () => ({ enabled }) } as never, undefined, undefined, undefined, undefined, undefined, async () => { await discovery.discover() })
  return { service, switchWorkspace: () => { workspace = workspace === 'a' ? 'b' : 'a' }, disable: () => { enabled = false } }
}

it('lists only the current workspace and profile; stale fact IDs cannot edit another workspace', async () => {
  const { service, switchWorkspace } = await fixture()
  const profile = await service.remember({ layer: 'profile', claim: 'Shared preference.', kind: 'preference' })
  const first = await service.remember({ layer: 'workspace', claim: 'Project A decision.', kind: 'fact' })
  switchWorkspace()
  const second = await service.remember({ layer: 'workspace', claim: 'Project B decision.', kind: 'fact' })
  expect((await service.listFacts()).map(fact => fact.id)).toEqual(expect.arrayContaining([profile.factId, second.factId]))
  expect((await service.listFacts()).map(fact => fact.id)).not.toContain(first.factId)
  expect(await service.getFact({ factId: first.factId })).toBeUndefined()
  await expect(service.revealSource({ factId: first.factId })).rejects.toThrow('not found')
  await expect(service.correct({ factId: first.factId, claim: 'Wrong workspace edit', reason: 'test' })).rejects.toThrow('not found')
  switchWorkspace()
  expect(await service.getFact({ factId: first.factId })).toMatchObject({ claim: 'Project A decision.' })
})

it('deduplicates within the same source and document, including concurrent requests', async () => {
  const { service, switchWorkspace } = await fixture()
  const input = { layer: 'workspace' as const, claim: 'Same words in independent projects.', kind: 'fact' as const }
  const first = await service.remember(input)
  switchWorkspace()
  const second = await service.remember(input)
  expect(second.factId).not.toBe(first.factId)
  const docs = await Promise.all(['first', 'second'].map(documentId => service.remember({ ...input, layer: 'research', documentId })))
  expect(docs[0].factId).not.toBe(docs[1].factId)
  const repeated = await Promise.all(Array.from({ length: 3 }, () => service.remember({ layer: 'profile', claim: 'One concurrent fact.', kind: 'fact' })))
  expect(new Set(repeated.map(result => result.factId)).size).toBe(1)
})

it('rejects new facts when Memory is disabled while keeping existing facts manageable', async () => {
  const { service, disable } = await fixture()
  const first = await service.remember({ layer: 'profile', claim: 'Existing fact.', kind: 'fact' })
  disable()
  await expect(service.remember({ layer: 'profile', claim: 'Must not save.', kind: 'fact' })).rejects.toThrow(/disabled/i)
  await service.forget({ factId: first.factId, reason: 'User request' })
  expect(await service.getFact({ factId: first.factId })).toMatchObject({ state: 'forgotten' })
})
