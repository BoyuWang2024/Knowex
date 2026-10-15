/** Automatic extraction deduplicates within the same evidence locator. Different
 * sources retain their provenance, and one note can contribute multiple facts. */
import type { MemoryExtractionCandidate } from './memory-candidate-schema'
import type { MemoryFact } from '../../shared/domain/memory'

export interface MemoryDedupDecision {
  action: 'keep' | 'skip'
  reason: 'new_fact' | 'exact_active_duplicate' | 'forgotten_duplicate'
}

export function decideMemoryCandidateDedup(candidate: MemoryExtractionCandidate, existing: MemoryFact[], context: { sourceId: string; documentId: string; regionId: string }): MemoryDedupDecision {
  const normalizedClaim = normalizeMemoryClaim(candidate.claim)
  const sameEvidence = existing.filter(fact => fact.layer === 'research' && fact.sourceId === context.sourceId
    && fact.documentId === context.documentId && fact.provenance.regionId === context.regionId && fact.kind === candidate.kind)
  if (sameEvidence.some(fact => fact.state === 'active' && normalizeMemoryClaim(fact.claim) === normalizedClaim)) return { action: 'skip', reason: 'exact_active_duplicate' }
  if (sameEvidence.some(fact => fact.state === 'forgotten' && normalizeMemoryClaim(fact.claim) === normalizedClaim)) return { action: 'skip', reason: 'forgotten_duplicate' }
  return { action: 'keep', reason: 'new_fact' }
}

export function normalizeMemoryClaim(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}
