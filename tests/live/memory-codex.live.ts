/** Opt-in integration through the actual application composition and installed
 * Codex. Only synthetic notes in a temporary profile/workspace are submitted. */
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it, vi } from 'vitest'
import { documentNotePath } from '../../src/main/notes/markdown-note-service'

const environment = vi.hoisted(() => ({ profile: '' }))
vi.mock('electron', () => ({ app: { getPath: () => environment.profile, getVersion: () => 'live-test' }, dialog: {}, safeStorage: { isEncryptionAvailable: () => false } }))
const { createAppServices } = await import('../../src/main/app-services')
const { ConfigStore } = await import('../../src/main/storage/config-store')

it('extracts a saved conversation with Codex and recalls the persisted fact after reopening', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knowex-codex-memory-live-'))
  const workspace = join(root, 'workspace')
  environment.profile = join(root, 'profile')
  await mkdir(workspace)
  const config = new ConfigStore()
  await config.setWorkspacePath(workspace)
  const services = createAppServices(config)
  let disposed = false
  try {
    const detection = await services.localTools.detect('codex')
    expect(detection.status).toBe('available')
    const ai = await services.aiConnections.saveConnection({ name: 'Memory integration test', provider: 'codex', transport: 'codex-cli', executablePath: detection.executablePath!, capabilities: { text: true, vision: false, streaming: false } })
    const selected = ai.connections.find(item => item.name === 'Memory integration test')!
    // Leave the default chat connection active: extraction must use this selection.
    expect(ai.activeConnectionId).not.toBe(selected.id)
    const settings = await services.memorySettings.getSettings()
    await services.memorySettings.saveSettings({ ...settings, enabled: true, injectIntoAI: true, extractionConnectionId: selected.id, backgroundExtraction: { ...settings.backgroundExtraction, enabled: true, paused: false, savedConversations: true } })
    await services.repository.ensureWorkspace()
    const document = { id: 'codex-memory-document', title: 'Synthetic research record', sourceName: 'synthetic.pdf', source: 'local' as const, kind: 'pdf' as const, openedAt: new Date().toISOString() }
    await services.repository.upsertDocument(document)
    const region = await services.regions.createMarkup({ documentId: document.id, pageOrSlide: 1, kind: 'note', rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.1 }, zoomAtCapture: 1 })
    await services.memoryJobRunner.start()
    await services.regions.update({ regionId: region.note.id, title: '', annotation: '', tags: [], conversation: [{ id: 'synthetic-preference', role: 'user', content: '我的科研笔记偏好是先用中文写结论，再按编号列出证据来源。', createdAt: new Date().toISOString() }] })
    await expect.poll(async () => {
      const activity = await services.memoryActivity.list()
      return activity.map(item => item.metadata?.state)
    }, { timeout: 105_000, interval: 1000 }).toContain('succeeded')
    const facts = await services.memory.listFacts()
    expect(facts.length).toBeGreaterThan(0)
    expect(facts[0]).toMatchObject({ documentId: document.id, provenance: { type: 'automatic_extraction', regionId: region.note.id } })
    const markdown = await readFile(documentNotePath(workspace, document), 'utf8')
    expect(markdown).toContain(facts[0].id)
    expect((await services.memory.recall({ query: '中文 科研 笔记' })).items.length).toBeGreaterThan(0)
    await services.dispose()
    disposed = true
    const reopened = createAppServices(config)
    try {
      expect((await reopened.memory.listFacts()).map(fact => fact.id)).toContain(facts[0].id)
      expect((await reopened.memory.recall({ query: '中文 科研 笔记' })).items.map(item => item.fact.id)).toContain(facts[0].id)
    } finally { await reopened.dispose() }
  } finally {
    if (!disposed) await services.dispose()
    await rm(root, { recursive: true, force: true })
  }
})
