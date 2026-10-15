/** Memory signals carry locators and their original source identity, never
 * annotation text; all extraction consent gates remain independently enforced. */
import { describe, expect, it, vi } from 'vitest'
import type { RegionRecord } from '../../shared/domain/models'
import { DEFAULT_MEMORY_SETTINGS, type MemorySettings } from '../../shared/domain/memory'
import { MemorySignalService, shouldQueueMemorySignal } from './memory-signal-service'

describe('MemorySignalService', () => {
  it('publishes locator-only annotation and saved conversation signals with stable hashes', async () => {
    const publish = vi.fn(async () => undefined)
    const service = new MemorySignalService({ sink: { publish }, idFactory: () => `sig-${publish.mock.calls.length + 1}`, now: () => '2026-08-11T00:00:00.000Z' })
    const previous = region({ annotation: '', conversation: [] })
    const updated = region({
      annotation: 'User prefers concise answers.',
      conversation: [{ role: 'user', content: 'I will finish the review by Friday.' }]
    })

    const signals = await service.publishRegionUpdate(previous, updated)

    expect(signals.map((signal) => signal.kind)).toEqual(['annotation', 'saved_conversation'])
    expect(signals.every((signal) => signal.documentId === 'doc-1' && signal.regionId === 'note-1')).toBe(true)
    expect(JSON.stringify(signals)).not.toContain('concise answers')
    expect(signals[0].contentHash).toMatch(/^[a-f0-9]{64}$/)
  })

  it('does not publish unchanged, pure question, or sensitive content', async () => {
    const publish = vi.fn(async () => undefined)
    const service = new MemorySignalService({ sink: { publish } })
    const previous = region({ annotation: 'What does this mean?' })
    await service.publishRegionUpdate(previous, region({ annotation: 'What does this mean?' }))
    await service.publishRegionUpdate(region({ annotation: '' }), region({ annotation: 'api_key = "abc1234567890SECRET"' }))

    expect(publish).not.toHaveBeenCalled()
  })

  it('retains the committed workspace identity for every eligible signal', async () => {
    const publish = vi.fn(async () => {})
    const service = new MemorySignalService({ sink: { publish } })
    const sourceId = 'ws_original'
    const updated = region({ annotation: 'User prefers concise evidence-based answers.', conversation: [{ role: 'user', content: 'I will finish the review by Friday.' }] })
    const signals = await service.publishRegionUpdate(region({ annotation: '', conversation: [] }), updated, sourceId)
    expect(signals).toHaveLength(2)
    for (const signal of signals) expect(publish).toHaveBeenCalledWith(signal, sourceId)
    await service.publishZoteroImports([updated], sourceId)
    expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'zotero_import' }), sourceId)
  })

  it('requires every opt-in gate before a signal can be queued', () => {
    const enabled: MemorySettings = {
      ...DEFAULT_MEMORY_SETTINGS,
      enabled: true,
      extractionConnectionId: 'conn-1',
      backgroundExtraction: { enabled: true, paused: false, annotations: true, savedConversations: false, zoteroImports: false }
    }

    expect(shouldQueueMemorySignal(DEFAULT_MEMORY_SETTINGS, 'annotation')).toBe(false)
    expect(shouldQueueMemorySignal({ ...enabled, enabled: false }, 'annotation')).toBe(false)
    expect(shouldQueueMemorySignal({ ...enabled, backgroundExtraction: { ...enabled.backgroundExtraction, enabled: false } }, 'annotation')).toBe(false)
    expect(shouldQueueMemorySignal({ ...enabled, backgroundExtraction: { ...enabled.backgroundExtraction, paused: true } }, 'annotation')).toBe(false)
    expect(shouldQueueMemorySignal({ ...enabled, extractionConnectionId: undefined }, 'annotation')).toBe(false)
    expect(shouldQueueMemorySignal(enabled, 'saved_conversation')).toBe(false)
    expect(shouldQueueMemorySignal(enabled, 'annotation')).toBe(true)
  })
})

function region(input: { annotation?: string; conversation?: Array<{ role: 'user' | 'assistant'; content: string }> }): RegionRecord {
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
      annotation: input.annotation ?? '',
      tags: [],
      conversation: input.conversation?.map((message, index) => ({
        id: `msg-${index}`,
        role: message.role,
        content: message.content,
        createdAt: '2026-08-11T00:00:00.000Z'
      })) ?? [],
      createdAt: '2026-08-11T00:00:00.000Z',
      updatedAt: '2026-08-11T00:00:00.000Z'
    }
  }
}
