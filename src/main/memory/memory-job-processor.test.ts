import { describe, expect, it, vi } from 'vitest'
import type { RegionRecord } from '../../shared/domain/models'
import type { MemoryFact, MemoryJobRecord } from '../../shared/domain/memory'
import { MemoryExtractionJobProcessor, persistedRegionText } from './memory-job-processor'
import { sha256 } from './memory-eligibility'

describe('MemoryExtractionJobProcessor', () => {
  it('rehydrates persisted Region text, verifies hash, and commits host-owned research facts', async () => {
    const region = makeRegion('The user prefers concise summaries.')
    const remember = vi.fn(async (input) => ({ factId: 'mem_1', status: 'committed' as const, fact: input }))
    const processor = new MemoryExtractionJobProcessor(
      { getRegion: vi.fn(async () => region), getWorkspaceIdentity: vi.fn(async () => ({ workspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' })) },
      { extract: vi.fn(async () => ({ promptVersion: 'v1', candidates: [{ claim: 'User prefers concise summaries.', kind: 'preference', evidenceQuote: 'prefers concise summaries', confidence: 0.9, entitySlugs: ['user'] }] })) } as never,
      { listFacts: vi.fn(async (): Promise<MemoryFact[]> => []), remember }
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
      { listFacts: vi.fn(), remember: vi.fn() }
    )

    await expect(processor.process({ ...job(makeRegion('Persisted text.')), documentId: 'fake-doc' })).rejects.toThrow('locator')
    await expect(processor.process({ ...job(makeRegion('Persisted text.')), contentHash: 'b'.repeat(64) })).rejects.toThrow('stale')
    await expect(processor.process({ ...job(makeRegion('Persisted text.')), sourceId: 'ws_223e4567-e89b-12d3-a456-426614174000' })).rejects.toThrow('active workspace')
    expect(extract).not.toHaveBeenCalled()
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
