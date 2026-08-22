/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { packMemoryContext } from './memory-token-packer'

function fact(id: string, claim: string): MemoryFact {
  return {
    id,
    layer: 'profile',
    sourceId: 'brain_123e4567-e89b-12d3-a456-426614174000',
    claim,
    kind: 'preference',
    entitySlugs: [],
    confidence: 1,
    notability: 'high',
    visibility: 'private',
    state: 'active',
    evidenceLevel: 'user_assertion',
    provenance: { type: 'manual', sourceId: 'brain_123e4567-e89b-12d3-a456-426614174000', evidenceSha256: 'b'.repeat(64) },
    createdAt: '2026-08-15T00:00:00.000Z'
  }
}

describe('memory token packer', () => {
  it('packs [M1] citations within budget for English and Chinese', () => {
    const packed = packMemoryContext([
      { fact: fact('mem_123e4567-e89b-12d3-a456-426614174001', 'User prefers Chinese answers.'), score: 1 },
      { fact: fact('mem_123e4567-e89b-12d3-a456-426614174002', '用户正在研究记忆检索。'), score: 0.9 }
    ], { tokenBudget: 80 })
    expect(packed.text).toContain('[M1]')
    expect(packed.text).toContain('[M2]')
    expect(packed.estimatedTokens).toBeLessThanOrEqual(80)
    expect(packed.items).toHaveLength(2)
  })

  it('drops lower priority facts instead of exceeding budget', () => {
    const packed = packMemoryContext([
      { fact: fact('mem_123e4567-e89b-12d3-a456-426614174001', 'short'), score: 1 },
      { fact: fact('mem_123e4567-e89b-12d3-a456-426614174002', 'x '.repeat(1000)), score: 0.5 }
    ], { tokenBudget: 40 })
    expect(packed.items.map((item) => item.factId)).toEqual(['mem_123e4567-e89b-12d3-a456-426614174001'])
    expect(packed.estimatedTokens).toBeLessThanOrEqual(40)
  })
})
