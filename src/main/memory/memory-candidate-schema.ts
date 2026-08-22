/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { z } from 'zod'
import { MEMORY_LIMITS, type MemoryKind, type MemoryNotability } from '../../shared/domain/memory'

const candidateSchema = z.object({
  claim: z.string().trim().min(1).max(MEMORY_LIMITS.claimMax),
  kind: z.enum(['event', 'preference', 'commitment', 'belief', 'fact']),
  evidenceQuote: z.string().trim().min(1).max(500),
  confidence: z.number().min(0).max(1),
  notability: z.enum(['high', 'medium', 'low']).optional(),
  entitySlugs: z.array(z.string().trim().min(1).max(80).regex(/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u)).max(MEMORY_LIMITS.entitySlugMaxCount).default([])
}).strict()

const outputSchema = z.object({
  candidates: z.array(candidateSchema).min(1).max(MEMORY_LIMITS.automaticCandidateMaxCount)
}).strict()

export interface MemoryExtractionCandidate {
  claim: string
  kind: MemoryKind
  evidenceQuote: string
  confidence: number
  notability?: MemoryNotability
  entitySlugs: string[]
}

export function parseMemoryExtractionCandidates(raw: string, sourceText?: string): MemoryExtractionCandidate[] {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}') || trimmed.includes('```')) throw new Error('Extraction output must be a strict JSON object.')
  if (trimmed.length > 4000) throw new Error('Extraction output exceeds the local safety limit.')
  const parsed = outputSchema.parse(JSON.parse(trimmed)) as { candidates: MemoryExtractionCandidate[] }
  if (sourceText !== undefined) {
    for (const candidate of parsed.candidates) {
      if (!sourceText.includes(candidate.evidenceQuote)) throw new Error('Extraction candidate is not grounded in persisted source text.')
    }
  }
  return parsed.candidates
}
