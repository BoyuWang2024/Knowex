/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { MemoryEntityService } from './memory-entity-service'

const fact: MemoryFact = {
  id: 'mem_123e4567-e89b-12d3-a456-426614174001',
  layer: 'workspace',
  sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
  claim: 'Knowex Memory supports entity lookup.',
  kind: 'fact',
  entitySlugs: ['knowex-memory', '检索'],
  confidence: 1,
  notability: 'high',
  visibility: 'source',
  state: 'active',
  evidenceLevel: 'user_assertion',
  provenance: { type: 'manual', sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000', evidenceSha256: 'a'.repeat(64) },
  createdAt: '2026-08-15T00:00:00.000Z'
}

describe('MemoryEntityService', () => {
  it('resolves entities by slug, display text, and CJK alias without LLM', async () => {
    const service = new MemoryEntityService({ listFacts: async () => [fact] })
    expect((await service.entity({ query: 'knowex memory' })).entities[0]).toMatchObject({ slug: 'knowex-memory', factIds: [fact.id] })
    expect((await service.entity({ query: '检索' })).entities[0]).toMatchObject({ slug: '检索' })
  })
})
