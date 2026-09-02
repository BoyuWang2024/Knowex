/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { decideMemoryCandidateDedup } from './memory-dedup'

describe('Memory extraction dedup', () => {
  it.each([
    ['exact active duplicate', [fact({ claim: 'User prefers Chinese.', state: 'active' })], 'exact_active_duplicate'],
    ['same Region kind duplicate', [fact({ claim: 'Different fact.', state: 'active', regionId: 'note-1' })], 'same_region_kind_duplicate'],
    ['forgotten duplicate', [fact({ claim: 'User prefers Chinese.', state: 'forgotten' })], 'forgotten_duplicate'],
    ['separate research evidence', [fact({ claim: 'Different fact.', state: 'active', regionId: 'note-2' })], 'new_fact'],
    ['expired fact stays separate', [fact({ claim: 'Old fact.', state: 'active', validUntil: '2026-01-01T00:00:00.000Z' })], 'new_fact']
  ])('handles %s conservatively', (_name, existing, reason) => {
    const decision = decideMemoryCandidateDedup({
      claim: 'User prefers Chinese.',
      kind: 'preference',
      evidenceQuote: 'prefers Chinese',
      confidence: 0.9,
      entitySlugs: []
    }, existing, { regionId: 'note-1' })

    expect(decision.reason).toBe(reason)
  })
})

function fact(input: { claim: string; state: MemoryFact['state']; regionId?: string; validUntil?: string }): MemoryFact {
  return {
    id: `mem_123e4567-e89b-12d3-a456-${Math.floor(Math.random() * 999999999999).toString().padStart(12, '0')}`,
    layer: 'research',
    sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
    documentId: 'doc-1',
    claim: input.claim,
    kind: 'preference',
    entitySlugs: [],
    confidence: 1,
    notability: 'medium',
    visibility: 'source',
    state: input.state,
    evidenceLevel: 'direct_quote',
    validUntil: input.validUntil,
    provenance: { type: 'automatic_extraction', sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', documentId: 'doc-1', regionId: input.regionId, evidenceSha256: 'a'.repeat(64) },
    createdAt: '2026-08-11T00:00:00.000Z'
  }
}
