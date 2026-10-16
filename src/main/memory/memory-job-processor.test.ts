/** Queue-to-provider regressions: a saved source is rehydrated with the selected
 * extraction connection, and revoked consent/cancellation prevents AI or writes. */
import { describe, expect, it, vi } from 'vitest'
import type { RegionRecord } from '../../shared/domain/models'
import type { MemoryFact, MemoryJobRecord } from '../../shared/domain/memory'
import { MemoryExtractionJobProcessor, persistedRegionText } from './memory-job-processor'
import { sha256 } from './memory-eligibility'
import { DEFAULT_MEMORY_SETTINGS } from '../../shared/domain/memory'
import { MemorySignalService } from './memory-signal-service'

const settings = { ...DEFAULT_MEMORY_SETTINGS, enabled: true, extractionConnectionId: 'memory-provider', backgroundExtraction: { ...DEFAULT_MEMORY_SETTINGS.backgroundExtraction, enabled: true, paused: false, annotations: true, savedConversations: true } }
const settingsService = { getSettings: async () => settings }

describe('MemoryExtractionJobProcessor', () => {
  it('forwards extraction choices from the same consent snapshot as its connection', async () => {
    const region = makeRegion('Saved source.')
    const extract = vi.fn(async () => ({ candidates: [] }))
    const processor = new MemoryExtractionJobProcessor({ getRegion: async () => region }, { extract } as never, { listFacts: async () => [], remember: vi.fn() }, { getSettings: async () => ({ ...settings, extractionInference: { model: 'memory-model', reasoningEffort: 'medium' as const } }) })
    await processor.process(job(region))
    expect(extract).toHaveBeenCalledWith(expect.objectContaining({ connectionId: 'memory-provider', inference: { model: 'memory-model', reasoningEffort: 'medium' } }))
  })
  it('reports a duplicate found under the file lock as skipped, including a correction after the preflight read', async () => {
    const region = makeRegion('The original claim may still be returned by the provider.')
    const processor = new MemoryExtractionJobProcessor({ getRegion: async () => region }, { extract: async () => ({ candidates: [{ claim: region.note.annotation, kind: 'fact', evidenceQuote: region.note.annotation, confidence: 1, entitySlugs: [] }] }) } as never, {
      listFacts: async () => [],
      remember: async () => ({ factId: 'mem_1', status: 'committed' as const, deduplicated: true })
    }, settingsService)
    expect(await processor.process(job(region))).toEqual({ committed: 0, skipped: 1 })
  })

  it('does not commit repeated candidates from the same provider response', async () => {
    const region = makeRegion('The user prefers concise summaries.')
    const candidate = { claim: 'User prefers concise summaries.', kind: 'preference', evidenceQuote: 'prefers concise summaries', confidence: .9, entitySlugs: [] }
    const remember = vi.fn(async () => ({ factId: 'mem_1', status: 'committed' as const }))
    const processor = new MemoryExtractionJobProcessor({ getRegion: async () => region }, { extract: async () => ({ candidates: [candidate, { ...candidate, claim: 'USER PREFERS CONCISE SUMMARIES.' }] }) } as never, { listFacts: async () => [], remember }, settingsService)
    expect(await processor.process(job(region))).toEqual({ committed: 1, skipped: 1 })
    expect(remember).toHaveBeenCalledOnce()
  })

  it('rehydrates persisted Region text, verifies hash, and commits host-owned research facts', async () => {
    const region = makeRegion('The user prefers concise summaries.')
    const remember = vi.fn(async (input) => ({ factId: 'mem_1', status: 'committed' as const, fact: input }))
    const processor = new MemoryExtractionJobProcessor(
      { getRegion: vi.fn(async () => region), getWorkspaceIdentity: vi.fn(async () => ({ workspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' })) },
      { extract: vi.fn(async () => ({ promptVersion: 'v1', candidates: [{ claim: 'User prefers concise summaries.', kind: 'preference', evidenceQuote: 'prefers concise summaries', confidence: 0.9, entitySlugs: ['user'] }] })) } as never,
      { listFacts: vi.fn(async (): Promise<MemoryFact[]> => []), remember }, settingsService
    )

    await expect(processor.process(job(region))).resolves.toEqual({ committed: 1, skipped: 0 })

    expect(remember.mock.calls[0][0]).toMatchObject({
      layer: 'research',
      documentId: 'doc-1',
      regionId: 'note-1',
      visibility: 'source',
      evidenceLevel: 'direct_quote',
      provenance: { type: 'automatic_extraction', evidenceSha256: sha256(persistedRegionText(region)) }
    })
    expect(JSON.stringify(remember.mock.calls[0][0])).not.toContain('fake-doc')
  })

  it('rejects stale, forged, or wrong-workspace job locators before provider calls', async () => {
    const extract = vi.fn()
    const processor = new MemoryExtractionJobProcessor(
      { getRegion: vi.fn(async () => makeRegion('Persisted text.')), getWorkspaceIdentity: vi.fn(async () => ({ workspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' })) },
      { extract } as never,
      { listFacts: vi.fn(), remember: vi.fn() }, settingsService
    )

    await expect(processor.process({ ...job(makeRegion('Persisted text.')), documentId: 'fake-doc' })).rejects.toThrow('locator')
    await expect(processor.process({ ...job(makeRegion('Persisted text.')), contentHash: 'b'.repeat(64) })).rejects.toThrow('stale')
    await expect(processor.process({ ...job(makeRegion('Persisted text.')), sourceId: 'ws_223e4567-e89b-12d3-a456-426614174000' })).rejects.toThrow('active workspace')
    expect(extract).not.toHaveBeenCalled()
  })

  it('uses the configured extraction connection instead of the active chat connection', async () => {
    const region = makeRegion('A durable source annotation.')
    const extract = vi.fn(async () => ({ candidates: [] }))
    const processor = new MemoryExtractionJobProcessor({ getRegion: async () => region }, { extract } as never, { listFacts: async () => [], remember: vi.fn() }, settingsService)
    await processor.process(job(region))
    expect(extract).toHaveBeenCalledWith(expect.objectContaining({ connectionId: 'memory-provider' }))
  })

  it('processes the exact saved conversation hashed by the signal service', async () => {
    const previous = makeRegion('Unrelated annotation.')
    const region = { ...previous, note: { ...previous.note, conversation: [{ id: 'message-1', role: 'user' as const, content: 'My preferred research language is Chinese.', createdAt: '2026-08-11T00:00:00.000Z' }] } }
    const signals = await new MemorySignalService({ sink: { publish: async () => {} } }).publishRegionUpdate(previous, region)
    const signal = signals.find(item => item.kind === 'saved_conversation')!
    expect(signal).toBeDefined()
    const extract = vi.fn(async () => ({ candidates: [] }))
    const processor = new MemoryExtractionJobProcessor({ getRegion: async () => region }, { extract } as never, { listFacts: async () => [], remember: vi.fn() }, settingsService)
    await processor.process({ ...job(region), kind: signal.kind, contentHash: signal.contentHash })
    expect(extract).toHaveBeenCalledWith(expect.objectContaining({ sourceText: 'user: My preferred research language is Chinese.' }))
  })

  it.each(['disabled', 'paused', 'source-disabled', 'missing-provider'])('does not send a queued job after %s', async mode => {
    const region = makeRegion('A durable source annotation.')
    const extract = vi.fn(async () => ({ candidates: [] }))
    const current = { ...settings, enabled: mode !== 'disabled', extractionConnectionId: mode === 'missing-provider' ? undefined : settings.extractionConnectionId, backgroundExtraction: { ...settings.backgroundExtraction, paused: mode === 'paused', annotations: mode !== 'source-disabled' } }
    const processor = new MemoryExtractionJobProcessor({ getRegion: async () => region }, { extract } as never, { listFacts: async () => [], remember: vi.fn() }, { getSettings: async () => current })
    await expect(processor.process(job(region))).rejects.toThrow()
    expect(extract).not.toHaveBeenCalled()
  })

  it('does not save a late provider response after cancellation', async () => {
    const region = makeRegion('A durable source annotation.')
    const controller = new AbortController()
    const extract = vi.fn(async () => {
      controller.abort()
      return { candidates: [{ claim: 'A durable source annotation.', kind: 'fact', evidenceQuote: 'durable source annotation', confidence: 0.9, entitySlugs: [] }] }
    })
    const remember = vi.fn()
    const processor = new MemoryExtractionJobProcessor({ getRegion: async () => region }, { extract } as never, { listFacts: async () => [], remember }, settingsService)
    await expect(processor.process(job(region), controller.signal)).rejects.toThrow()
    expect(remember).not.toHaveBeenCalled()
  })
})

function makeRegion(annotation: string): RegionRecord {
  return {
    asset: {
      id: 'H-1',
      kind: 'highlight',
      selectedText: 'Persisted quote.',
      anchor: { documentId: 'doc-1', pageOrSlide: 1, rect: { x: 0, y: 0, width: 1, height: 0.1 }, zoomAtCapture: 1 },
      createdAt: '2026-08-11T00:00:00.000Z'
    },
    note: {
      id: 'note-1',
      assetId: 'H-1',
      title: '',
      annotation,
      tags: [],
      conversation: [],
      createdAt: '2026-08-11T00:00:00.000Z',
      updatedAt: '2026-08-11T00:00:00.000Z'
    }
  }
}

function job(region: RegionRecord): MemoryJobRecord {
  return {
    id: 'mjob-1',
    kind: 'annotation',
    sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
    documentId: region.asset.anchor.documentId,
    regionId: region.note.id,
    contentHash: sha256(persistedRegionText(region)),
    promptVersion: 'memory-extract-v1',
    idempotencyKey: 'key',
    state: 'running',
    attempts: 1,
    updatedAt: '2026-08-11T00:00:00.000Z'
  }
}
