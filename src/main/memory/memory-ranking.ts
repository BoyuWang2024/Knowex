/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import type { MemoryFact } from '../../shared/domain/memory'

export interface MemoryRankCandidate {
  fact: MemoryFact
  lexicalRank: number
  metadataRank?: number
}

export interface RankedMemoryCandidate {
  fact: MemoryFact
  baseScore: number
  metadataBoost: number
  score: number
}

export function rankMemoryCandidates(candidates: MemoryRankCandidate[], options: { sourceIds?: string[] } = {}): RankedMemoryCandidate[] {
  const sourceIds = new Set(options.sourceIds ?? [])
  return candidates
    .filter((candidate) => candidate.fact.state === 'active')
    .filter((candidate) => !sourceIds.size || sourceIds.has(candidate.fact.sourceId))
    .map((candidate) => {
      const baseScore = reciprocalRank(candidate.lexicalRank) + (candidate.metadataRank ? reciprocalRank(candidate.metadataRank) : 0)
      const rawBoost = metadataBoost(candidate.fact)
      const metadataBoostValue = Math.min(rawBoost, baseScore * 0.25)
      return { fact: candidate.fact, baseScore, metadataBoost: metadataBoostValue, score: baseScore + metadataBoostValue }
    })
    .sort((a, b) => b.score - a.score || a.fact.createdAt.localeCompare(b.fact.createdAt) || a.fact.id.localeCompare(b.fact.id))
}

function reciprocalRank(rank: number): number {
  return 1 / (60 + Math.max(1, rank))
}

function metadataBoost(fact: MemoryFact): number {
  let boost = 0
  if (fact.notability === 'high') boost += 0.1
  if (fact.evidenceLevel === 'direct_quote' || fact.evidenceLevel === 'grounded_synthesis') boost += 0.05
  if (fact.confidence >= 0.9) boost += 0.05
  return boost
}
