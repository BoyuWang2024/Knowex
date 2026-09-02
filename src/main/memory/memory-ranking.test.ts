/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { rankMemoryCandidates } from './memory-ranking'

function fact(id: string, claim: string, overrides: Partial<MemoryFact> = {}): MemoryFact {
  return {
    id,
    layer: 'workspace',
    sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
    claim,
    kind: 'fact',
    entitySlugs: [],
    confidence: 1,
    notability: 'medium',
    visibility: 'source',
    state: 'active',
    evidenceLevel: 'user_assertion',
    provenance: { type: 'manual', sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', evidenceSha256: 'a'.repeat(64) },
    createdAt: '2026-08-15T00:00:00.000Z',
    ...overrides
  }
}

describe('memory ranking', () => {
  it('uses RRF constant 60 and stable tie ordering', () => {
    const ranked = rankMemoryCandidates([
      { fact: fact('mem_123e4567-e89b-12d3-a456-426614174001', 'alpha'), lexicalRank: 1, metadataRank: 2 },
      { fact: fact('mem_123e4567-e89b-12d3-a456-426614174002', 'beta'), lexicalRank: 2, metadataRank: 1 }
    ])
    expect(ranked[0].baseScore).toBeCloseTo(1 / 61 + 1 / 62, 5)
    expect(ranked.map((item) => item.fact.id)).toEqual([
      'mem_123e4567-e89b-12d3-a456-426614174001',
      'mem_123e4567-e89b-12d3-a456-426614174002'
    ])
  })

  it('excludes inactive/out-of-scope facts and limits metadata boosts', () => {
    const ranked = rankMemoryCandidates([
      { fact: fact('mem_123e4567-e89b-12d3-a456-426614174001', 'active high', { notability: 'high' }), lexicalRank: 3, metadataRank: 1 },
      { fact: fact('mem_123e4567-e89b-12d3-a456-426614174002', 'forgotten', { state: 'forgotten' }), lexicalRank: 1, metadataRank: 1 },
      { fact: fact('mem_123e4567-e89b-12d3-a456-426614174003', 'other source', { sourceId: 'ws_123e4567-e89b-12d3-a456-426614174999' }), lexicalRank: 1, metadataRank: 1 }
    ], { sourceIds: ['ws_123e4567-e89b-12d3-a456-426614174000'] })
    expect(ranked).toHaveLength(1)
    expect(ranked[0].fact.claim).toBe('active high')
    expect(ranked[0].metadataBoost).toBeLessThanOrEqual(ranked[0].baseScore * 0.25)
  })
})
