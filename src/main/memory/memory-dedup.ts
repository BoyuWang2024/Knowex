/** Automatic extraction deduplicates within the same evidence locator. Different
 * sources retain their provenance, and one note can contribute multiple facts. */
import type { MemoryExtractionCandidate } from './memory-candidate-schema'
import type { MemoryFact } from '../../shared/domain/memory'
import { sha256Text } from './memory-projection'

export interface MemoryDedupDecision {
  action: 'keep' | 'skip'
  reason: 'new_fact' | 'exact_active_duplicate' | 'forgotten_duplicate' | 'corrected_duplicate'
  factId?: string
}

export function decideMemoryCandidateDedup(candidate: Pick<MemoryExtractionCandidate, 'claim' | 'kind'>, existing: MemoryFact[], context: { sourceId: string; documentId: string; regionId?: string }): MemoryDedupDecision {
  const normalizedClaim = normalizeMemoryClaim(candidate.claim)
  const sameEvidence = existing.filter(fact => fact.layer === 'research' && fact.sourceId === context.sourceId
    && fact.documentId === context.documentId && fact.provenance.regionId === context.regionId && fact.kind === candidate.kind)
  const active = sameEvidence.find(fact => fact.state === 'active' && normalizeMemoryClaim(fact.claim) === normalizedClaim)
  if (active) return { action: 'skip', reason: 'exact_active_duplicate', factId: active.id }
  const forgotten = sameEvidence.find(fact => fact.state === 'forgotten' && normalizeMemoryClaim(fact.claim) === normalizedClaim)
  if (forgotten) return { action: 'skip', reason: 'forgotten_duplicate', factId: forgotten.id }
  const hash = hashMemoryClaim(candidate.claim)
  const corrected = sameEvidence.find(fact => fact.provenance.supersededClaimHashes?.some(previous => previous.toLowerCase() === hash))
  if (corrected) return { action: 'skip', reason: 'corrected_duplicate', factId: corrected.id }
  return { action: 'keep', reason: 'new_fact' }
}

export function normalizeMemoryClaim(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** Hashes retain correction intent without duplicating the rejected text. The
 * same normalization is used both when correcting and when extracting again. */
export function hashMemoryClaim(value: string): string {
  return sha256Text(normalizeMemoryClaim(value))
}
