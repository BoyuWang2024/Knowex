/** Recall regression tests: canonical fact identity must survive ranking, token
 * packing and index degradation so the AI citation trace never points elsewhere. */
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
  const scope = { profileSourceId: 'brain_123e4567-e89b-12d3-a456-426614174000', currentWorkspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' }

  it('does not allow source filters to expand the current workspace boundary', async () => {
    const foreign = fact('mem_123e4567-e89b-12d3-a456-426614174099', 'Foreign memory.', 'ws_123e4567-e89b-12d3-a456-426614174099')
    const searchFacts = vi.fn(async () => [{ fact: foreign, filePath: 'foreign.md', fileSha256: 'a'.repeat(64), terms: ['memory'], score: 1 }])
    const service = new MemoryRecallService({ index: { searchFacts } as never, scope, isFresh: async () => true, markdownFallback: async () => [foreign] })
    expect((await service.recall({ query: 'memory', sourceIds: [foreign.sourceId] })).items).toEqual([])
    expect(searchFacts).not.toHaveBeenCalled()
  })

  it('keeps citation identity when an oversized higher-ranked fact is skipped', async () => {
    const oversized = fact('mem_123e4567-e89b-12d3-a456-426614174001', 'memory '.repeat(400))
    const compact = fact('mem_123e4567-e89b-12d3-a456-426614174002', 'Memory uses local Markdown.')
    const service = new MemoryRecallService({
      index: { searchFacts: async () => [oversized, compact].map((fact) => ({ fact, filePath: 'memory.md', fileSha256: 'a'.repeat(64), terms: ['memory'], score: 1 })) } as never,
      scope, isFresh: async () => true, markdownFallback: async () => []
    })
    const result = await service.recall({ query: 'memory', tokenBudget: 60 })
    expect(result.packedText).toContain('[M1] Memory uses local Markdown.')
    expect(result.items).toEqual([{ fact: compact, marker: '[M1]', score: expect.any(Number) }])
  })

  it('matches fallback citations to packed facts even when equal scores reorder them', async () => {
    const second = fact('mem_123e4567-e89b-12d3-a456-426614174002', 'Memory second source.')
    const first = fact('mem_123e4567-e89b-12d3-a456-426614174001', 'Memory first source.')
    const service = new MemoryRecallService({
      index: { searchFacts: async () => { throw new Error('index offline') } } as never,
      scope, isFresh: async () => true, markdownFallback: async () => [second, first]
    })
    const result = await service.recall({ query: 'memory' })
    for (const item of result.items) expect(result.packedText).toContain(`${item.marker} ${item.fact.claim}`)
  })

  it('filters unrelated, forgotten and foreign facts during Markdown fallback', async () => {
    const wanted = fact('mem_123e4567-e89b-12d3-a456-426614174003', '石墨烯电导率实验记录。')
    const service = new MemoryRecallService({
      index: { searchFacts: async () => { throw new Error('index offline') } } as never,
      scope, isFresh: async () => true,
      markdownFallback: async () => [
        fact('mem_123e4567-e89b-12d3-a456-426614174001', 'Unrelated weather report.'),
        { ...fact('mem_123e4567-e89b-12d3-a456-426614174002', '石墨烯旧结论'), state: 'forgotten' },
        wanted,
        fact('mem_123e4567-e89b-12d3-a456-426614174004', '石墨烯其他项目', 'ws_123e4567-e89b-12d3-a456-426614174999')
      ]
    })
    const result = await service.recall({ query: '石墨烯', limit: 1 })
    expect(result.items.map((item) => item.fact.id)).toEqual([wanted.id])
    expect(result.packedText).not.toContain('weather')
  })

  it('uses canonical matching facts when the derived index is empty or stale', async () => {
    const current = fact('mem_123e4567-e89b-12d3-a456-426614174001', 'Memory corrected in Markdown.')
    for (const stale of [false, true]) {
      const service = new MemoryRecallService({
        index: { searchFacts: async () => stale ? [{ fact: { ...current, claim: 'Memory obsolete.' }, filePath: 'memory.md', fileSha256: 'a'.repeat(64), terms: ['memory'], score: 1 }] : [] } as never,
        scope, isFresh: async () => false, markdownFallback: async () => [current]
      })
      const result = await service.recall({ query: 'memory' })
      expect(result.searchMode).toBe('markdown_fallback')
      expect(result.items.map((item) => item.fact.claim)).toEqual(['Memory corrected in Markdown.'])
      expect(result.packedText).not.toContain('obsolete')
    }
  })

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
