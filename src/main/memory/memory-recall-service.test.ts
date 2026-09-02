/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it, vi } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { MemoryRecallService } from './memory-recall-service'

function fact(id: string, claim: string, sourceId = 'ws_123e4567-e89b-12d3-a456-426614174000'): MemoryFact {
  return {
    id,
    layer: sourceId.startsWith('brain_') ? 'profile' : 'workspace',
    sourceId,
    claim,
    kind: 'fact',
    entitySlugs: ['recall'],
    confidence: 1,
    notability: 'high',
    visibility: sourceId.startsWith('brain_') ? 'private' : 'source',
    state: 'active',
    evidenceLevel: 'user_assertion',
    provenance: { type: 'manual', sourceId, evidenceSha256: 'a'.repeat(64) },
    createdAt: '2026-08-15T00:00:00.000Z'
  }
}

describe('MemoryRecallService', () => {
  it('recalls lexical candidates within default profile/current workspace scope', async () => {
    const index = {
      searchFacts: vi.fn(async () => [
        { fact: fact('mem_123e4567-e89b-12d3-a456-426614174001', 'Recall uses lexical terms.'), filePath: 'workspace.md', fileSha256: 'a'.repeat(64), terms: ['recall'], score: 1 },
        { fact: fact('mem_123e4567-e89b-12d3-a456-426614174002', 'Other workspace.', 'ws_123e4567-e89b-12d3-a456-426614174999'), filePath: 'other.md', fileSha256: 'b'.repeat(64), terms: ['recall'], score: 1 }
      ])
    }
    const service = new MemoryRecallService({
      index: index as never,
      scope: { profileSourceId: 'brain_123e4567-e89b-12d3-a456-426614174000', currentWorkspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' },
      isFresh: async (candidate) => candidate.fact.sourceId.endsWith('4000'),
      markdownFallback: async () => []
    })
    const result = await service.recall({ query: 'recall' })
    expect(result.searchMode).toBe('keyword')
    expect(result.items.map((item) => item.fact.claim)).toEqual(['Recall uses lexical terms.'])
    expect(index.searchFacts).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ sourceIds: expect.arrayContaining(['ws_123e4567-e89b-12d3-a456-426614174000']) }))
  })

  it('falls back to bounded Markdown scan when the index fails', async () => {
    const service = new MemoryRecallService({
      index: { searchFacts: vi.fn(async () => { throw new Error('index down') }) } as never,
      scope: { profileSourceId: 'brain_123e4567-e89b-12d3-a456-426614174000', currentWorkspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' },
      isFresh: async () => true,
      markdownFallback: async () => [fact('mem_123e4567-e89b-12d3-a456-426614174003', 'Markdown fallback recall.')]
    })
    const result = await service.recall({ query: 'fallback' })
    expect(result.searchMode).toBe('markdown_fallback')
    expect(result.items[0].fact.claim).toBe('Markdown fallback recall.')
  })
})
