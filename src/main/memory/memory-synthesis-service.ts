/** Memory synthesis composes recalled canonical facts into a read-only summary; it never writes new facts or calls providers. */
import type { MemoryRecallService } from './memory-recall-service'
import type { MemorySynthesizeInput, MemorySynthesizeResult, MemoryTraceItem } from '../../shared/domain/memory'

export class MemorySynthesisService {
  constructor(private readonly recall: Pick<MemoryRecallService, 'recall'>) {}

  async synthesize(input: MemorySynthesizeInput): Promise<MemorySynthesizeResult> {
    const recalled = await this.recall.recall({
      query: input.question,
      sourceIds: input.sourceIds,
      tokenBudget: 4000,
      limit: 25
    })
    if (!recalled.items.length) {
      return {
        answer: 'No grounded memory facts were found for this synthesis.',
        citations: [],
        contradictions: [],
        gaps: ['No recalled facts matched the question.'],
        generatedBySynthesis: true,
        saved: false
      }
    }
    const citations: MemoryTraceItem[] = recalled.items.map((item) => ({
      factId: item.fact.id,
      label: item.marker,
      sourceId: item.fact.sourceId,
      documentId: item.fact.documentId
    }))
    const activeClaims = recalled.items.map((item) => item.fact.claim.trim()).filter(Boolean)
    return {
      answer: activeClaims.slice(0, 8).map((claim, index) => `${index + 1}. ${claim}`).join('\n'),
      citations,
      contradictions: findContradictions(activeClaims),
      gaps: recalled.items.length < 2 ? ['Only one fact was available; treat synthesis as narrow.'] : [],
      generatedBySynthesis: true,
      saved: false
    }
  }
}

function findContradictions(claims: string[]): string[] {
  const lower = claims.map((claim) => claim.toLowerCase())
  const contradictions: string[] = []
  for (let i = 0; i < lower.length; i += 1) {
    for (let j = i + 1; j < lower.length; j += 1) {
      if ((lower[i].includes('not ') && lower[i].replace('not ', '') === lower[j]) || (lower[j].includes('not ') && lower[j].replace('not ', '') === lower[i])) {
        contradictions.push(`${claims[i]} / ${claims[j]}`)
      }
    }
  }
  return contradictions.slice(0, 10)
}
