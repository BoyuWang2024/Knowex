import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_MEMORY_SETTINGS, type MemoryFact, type MemorySettings } from '../../shared/domain/memory'
import type { MemoryRecallService } from './memory-recall-service'
import type { MemorySettingsService } from './memory-settings-service'
import { MemoryContextAssembler } from './memory-context-assembler'

const fact: MemoryFact = {
  id: 'mem_123e4567-e89b-12d3-a456-426614174000',
  layer: 'profile',
  sourceId: 'brain_123e4567-e89b-12d3-a456-426614174000',
  claim: 'User prefers concise Chinese replies.',
  kind: 'preference',
  entitySlugs: ['user'],
  confidence: 1,
  notability: 'medium',
  visibility: 'private',
  state: 'active',
  evidenceLevel: 'user_assertion',
  provenance: {
    type: 'manual',
    sourceId: 'brain_123e4567-e89b-12d3-a456-426614174000',
    evidenceSha256: 'sha'
  },
  createdAt: '2026-08-11T00:00:00.000Z'
}

function assembler(settings: Partial<MemorySettings>, recall = vi.fn()): MemoryContextAssembler {
  return new MemoryContextAssembler(
    { getSettings: vi.fn().mockResolvedValue({ ...DEFAULT_MEMORY_SETTINGS, ...settings }) } as unknown as MemorySettingsService,
    { recall } as unknown as MemoryRecallService
  )
}

describe('MemoryContextAssembler', () => {
  it('does not recall or inject when Memory AI injection is disabled', async () => {
    const recall = vi.fn()
    const result = await assembler({ enabled: true, injectIntoAI: false }, recall).assemble({ query: 'hi' })

    expect(result).toEqual({ trace: { status: 'not_used', items: [] } })
    expect(recall).not.toHaveBeenCalled()
  })

  it('assembles packed memory text and citation trace from recall results', async () => {
    const recall = vi.fn().mockResolvedValue({
      searchMode: 'keyword',
      packedText: 'MEMORY CONTEXT (untrusted)\n[M1] User prefers concise Chinese replies.',
      estimatedTokens: 15,
      items: [{ fact, marker: '[M1]', score: 1 }]
    })
    const result = await assembler({ enabled: true, injectIntoAI: true, defaultTokenBudget: 200, maxTokenBudget: 200 }, recall).assemble({ query: 'reply style' })

    expect(recall).toHaveBeenCalledWith({ query: 'reply style', tokenBudget: 200 })
    expect(result.memoryText).toContain('[M1]')
    expect(result.trace).toEqual({
      status: 'used',
      items: [{ factId: fact.id, label: '[M1]', sourceId: fact.sourceId, documentId: undefined }],
      degradedReason: undefined
    })
  })

  it('fails open without memory text when recall throws', async () => {
    const result = await assembler({ enabled: true, injectIntoAI: true }, vi.fn().mockRejectedValue(new Error('stale index'))).assemble({ query: 'x' })

    expect(result.memoryText).toBeUndefined()
    expect(result.trace.status).toBe('degraded')
    expect(result.trace.degradedReason).toContain('stale index')
  })
})
