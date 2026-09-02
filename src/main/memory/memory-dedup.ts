/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import type { MemoryExtractionCandidate } from './memory-candidate-schema'
import type { MemoryFact } from '../../shared/domain/memory'

export interface MemoryDedupDecision {
  action: 'keep' | 'skip'
  reason: 'new_fact' | 'exact_active_duplicate' | 'same_region_kind_duplicate' | 'forgotten_duplicate'
}

export function decideMemoryCandidateDedup(candidate: MemoryExtractionCandidate, existing: MemoryFact[], context: { documentId?: string; regionId?: string }): MemoryDedupDecision {
  const normalizedClaim = normalize(candidate.claim)
  if (existing.some((fact) => fact.state === 'active' && normalize(fact.claim) === normalizedClaim)) return { action: 'skip', reason: 'exact_active_duplicate' }
  if (existing.some((fact) => fact.state === 'forgotten' && normalize(fact.claim) === normalizedClaim)) return { action: 'skip', reason: 'forgotten_duplicate' }
  if (context.regionId && existing.some((fact) => fact.state === 'active' && fact.provenance.regionId === context.regionId && fact.kind === candidate.kind)) {
    return { action: 'skip', reason: 'same_region_kind_duplicate' }
  }
  return { action: 'keep', reason: 'new_fact' }
}

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}
