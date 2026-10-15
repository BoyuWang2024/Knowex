/** Production composition checks include cold-start Memory discovery without opening its UI. */
import { tmpdir } from 'node:os'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import type { ConfigStore } from './storage/config-store'

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => tmpdir()),
    getVersion: vi.fn(() => '0.7.0-test')
  }
}))

const { createAppServices } = await import('./app-services')
const { ConfigStore: RealConfigStore } = await import('./storage/config-store')

describe('createAppServices cross-feature composition', () => {
  it('finds canonical Memory on the first AI request after restart and index reset', async () => {
    const root = await mkdtemp(join(tmpdir(), 'knowex-memory-cold-start-'))
    vi.mocked(app.getPath).mockReturnValue(join(root, 'profile'))
    const config = new RealConfigStore()
    await mkdir(join(root, 'workspace'))
    await config.setWorkspacePath(join(root, 'workspace'))
    const services = createAppServices(config)
    let reopened: ReturnType<typeof createAppServices> | undefined
    try {
      await services.memorySettings.saveSettings({ ...await services.memorySettings.getSettings(), enabled: true, injectIntoAI: true })
      await services.repository.upsertDocument({ id: 'fixture', title: 'Fixture', source: 'local', sourceName: 'fixture.pdf', kind: 'pdf', openedAt: new Date().toISOString() })
      const region = await services.regions.createMarkup({ kind: 'note', documentId: 'fixture', pageOrSlide: 1, rect: { x: .1, y: .1, width: .2, height: .1 }, zoomAtCapture: 1, color: 'yellow' })
      const fact = await services.memory.remember({ layer: 'workspace', claim: 'Synthetic preference: use numbered evidence in research notes.', kind: 'preference' })
      await services.memory.deleteDerivedIndex()
      await services.dispose()
      reopened = createAppServices(config)
      // No listFacts/recall/UI refresh before the production AI preparation.
      const prepared = await reopened.ai.prepareAsk({ regionId: region.note.id, question: 'research notes evidence', includeRegionImage: false, history: [] })
      expect(prepared.memoryTrace?.items.map(item => item.factId)).toContain(fact.factId)
      expect(JSON.stringify(prepared.request)).toContain('use numbered evidence')
    } finally {
      await (reopened ?? services).dispose()
      vi.mocked(app.getPath).mockReturnValue(tmpdir())
      await rm(root, { recursive: true, force: true })
    }
  })

  it('adds Memory and Video services without replacing AI, Exa, or Zotero composition', () => {
    const services = createAppServices({} as ConfigStore)

    expect(services.memoryJobRunner).toMatchObject({
      start: expect.any(Function),
      wake: expect.any(Function),
      pause: expect.any(Function),
      resume: expect.any(Function),
      dispose: expect.any(Function)
    })
    expect(services.memoryBackfill).toBeDefined()
    expect(services.memorySynthesis).toBeDefined()
    expect(services.memoryDiagnostics).toBeDefined()
    expect(services.memory).toBeDefined()
    expect(services.video).toBeDefined()
    expect(services.ai).toBeDefined()
    expect(services.exa).toBeDefined()
    expect(services.zotero).toBeDefined()
    expect(services.zoteroWeb).toBeDefined()
  })
})
