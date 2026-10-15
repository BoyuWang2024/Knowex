/** Memory synthesis composes recalled canonical facts into a read-only summary; it never writes new facts or calls providers. */
import type { MemoryRecallService } from './memory-recall-service'
import type { MemorySynthesizeInput, MemorySynthesizeResult, MemoryTraceItem } from '../../shared/domain/memory'

export class MemorySynthesisService {
  constructor(private readonly recall: Pick<MemoryRecallService, 'recall'>) {}

  async synthesize(input: MemorySynthesizeInput): Promise<MemorySynthesizeResult> {
    const chinese = input.language === 'zh-CN'
    const recalled = await this.recall.recall({
      query: input.question,
      sourceIds: input.sourceIds,
      tokenBudget: 4000,
      limit: 25
    })
    const used = recalled.items.filter(item => item.fact.claim.trim()).slice(0, 8)
    if (!used.length) {
      return {
        answer: chinese ? '没有找到与问题相关的已保存记忆。' : 'No grounded memory facts were found for this synthesis.',
        citations: [],
        contradictions: [],
        gaps: [chinese ? '请换用记忆中的关键词，或先保存相关事实。' : 'No recalled facts matched the question.'],
        generatedBySynthesis: true,
        saved: false
      }
    }
    // A citation must refer to a displayed claim, never to an omitted candidate.
    const citations: MemoryTraceItem[] = used.map((item) => ({
      factId: item.fact.id,
      label: item.marker,
      sourceId: item.fact.sourceId,
      documentId: item.fact.documentId
    }))
    const activeClaims = used.map((item) => item.fact.claim.trim())
    return {
      answer: used.map((item, index) => `${index + 1}. ${item.marker} ${item.fact.claim.trim()}`).join('\n'),
      citations,
      contradictions: findContradictions(activeClaims),
      gaps: used.length < 2 ? [chinese ? '当前仅有一条相关事实，摘要覆盖范围有限。' : 'Only one fact was available; treat synthesis as narrow.'] : [],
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
