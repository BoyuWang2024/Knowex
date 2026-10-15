/** Verifies Memory synthesis is read-only and grounded in recalled canonical facts. */
import { describe, expect, it } from 'vitest'
import type { MemoryRecallService } from './memory-recall-service'
import { MemorySynthesisService } from './memory-synthesis-service'
import type { MemoryFact } from '../../shared/domain/memory'
import { synthesizeMemoryInputSchema } from '../../shared/contracts/schemas/memory'

const fact: MemoryFact = {
  id: 'mem_123e4567-e89b-12d3-a456-426614174000',
  layer: 'workspace',
  sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
  claim: 'Synthesize must not auto-save.',
  kind: 'fact',
  entitySlugs: ['synthesis'],
  confidence: 1,
  notability: 'high',
  visibility: 'source',
  state: 'active',
  evidenceLevel: 'user_assertion',
  provenance: { type: 'manual', sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', evidenceSha256: 'a'.repeat(64) },
  createdAt: '2026-08-16T00:00:00.000Z'
}

describe('MemorySynthesisService', () => {
  it('allows read-only synthesis without a destination and cites only displayed facts', async () => {
    const items = Array.from({ length: 10 }, (_, index) => ({ fact: { ...fact, id: `fact-${index}`, claim: `Claim ${index}.` }, marker: `[M${index + 1}]`, score: 1 }))
    const service = new MemorySynthesisService({ recall: async () => ({ searchMode: 'keyword', items, packedText: '', estimatedTokens: 100 }) } as unknown as MemoryRecallService)
    expect(synthesizeMemoryInputSchema.safeParse({ question: 'summary' }).success).toBe(true)
    const result = await service.synthesize({ question: 'summary' } as never)
    expect(result.citations).toHaveLength(8)
    for (const citation of result.citations) expect(result.answer).toContain(citation.label)
    expect(result.answer).not.toContain('Claim 8.')
  })

  it('localizes the empty result without requiring a provider or writing facts', async () => {
    const service = new MemorySynthesisService({ recall: async () => ({ searchMode: 'keyword', items: [], packedText: '', estimatedTokens: 0 }) } as unknown as MemoryRecallService)
    const result = await service.synthesize({ question: '空查询', language: 'zh-CN' } as never)
    expect(result.answer).toContain('没有找到')
    expect(result.saved).toBe(false)
  })
  it('synthesizes only from recalled facts and does not save by default', async () => {
    const service = new MemorySynthesisService({ recall: async () => ({ searchMode: 'keyword', items: [{ fact, marker: '[M1]', score: 1 }], packedText: '[M1] Synthesize must not auto-save.', estimatedTokens: 8 }) } as unknown as MemoryRecallService)
    await expect(service.synthesize({ question: 'summarize', destinationDocumentId: 'doc-1' })).resolves.toMatchObject({
      saved: false,
      generatedBySynthesis: true,
      citations: [{ factId: fact.id, label: '[M1]' }]
    })
  })

  it('reports gaps when no facts are recalled', async () => {
    const service = new MemorySynthesisService({ recall: async () => ({ searchMode: 'keyword', items: [], packedText: '', estimatedTokens: 0 }) } as unknown as MemoryRecallService)
    const result = await service.synthesize({ question: 'anything', destinationDocumentId: 'doc-1' })
    expect(result.gaps).toContain('No recalled facts matched the question.')
    expect(result.saved).toBe(false)
  })
})
