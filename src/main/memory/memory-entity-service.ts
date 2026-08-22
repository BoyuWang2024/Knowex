/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import type { MemoryEntityInput, MemoryEntityResult, MemoryFact } from '../../shared/domain/memory'
import { buildLexicalTerms, normalizeLexicalText } from './memory-lexical'

export interface MemoryEntityServiceOptions {
  listFacts(): Promise<MemoryFact[]>
}

export class MemoryEntityService {
  constructor(private readonly options: MemoryEntityServiceOptions) {}

  async entity(input: MemoryEntityInput): Promise<MemoryEntityResult> {
    const query = normalizeLexicalText(input.query).replace(/\s+/g, '-')
    const queryTerms = new Set(buildLexicalTerms(input.query))
    const sourceIds = new Set(input.sourceIds ?? [])
    const bySlug = new Map<string, { slug: string; displayName: string; factIds: string[]; score: number }>()
    for (const fact of await this.options.listFacts()) {
      if (fact.state !== 'active') continue
      if (sourceIds.size && !sourceIds.has(fact.sourceId)) continue
      for (const slug of fact.entitySlugs) {
        const normalizedSlug = normalizeLexicalText(slug).replace(/\s+/g, '-')
        const terms = buildLexicalTerms(slug)
        const score = normalizedSlug === query ? 3 : terms.some((term) => queryTerms.has(term)) ? 2 : normalizedSlug.includes(query) || query.includes(normalizedSlug) ? 1 : 0
        if (!score) continue
        const existing = bySlug.get(slug) ?? { slug, displayName: slug, factIds: [], score }
        if (!existing.factIds.includes(fact.id)) existing.factIds.push(fact.id)
        existing.score = Math.max(existing.score, score)
        bySlug.set(slug, existing)
      }
    }
    return { entities: [...bySlug.values()].sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug)).map(({ score: _score, ...entity }) => entity) }
  }
}
