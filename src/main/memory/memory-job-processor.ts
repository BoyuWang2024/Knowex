/** Rehydrates Memory extraction jobs from persisted Regions; stale hashes or workspace-source mismatches are rejected before any AI call. */
import type { RegionRecord } from '../../shared/domain/models'
import type { MemoryFact, MemoryJobRecord, MemoryMutationResult, RememberMemoryInput } from '../../shared/domain/memory'
import type { MemoryExtractionService } from './memory-extraction-service'
import { decideMemoryCandidateDedup } from './memory-dedup'
import { sha256 } from './memory-eligibility'

export interface MemoryJobProcessorRepository {
  getRegion(regionId: string): Promise<RegionRecord>
  getWorkspaceIdentity?(): Promise<{ workspaceId: string }>
}

export interface MemoryJobProcessorMemory {
  listFacts(): Promise<MemoryFact[]>
  remember(input: RememberMemoryInput): Promise<MemoryMutationResult>
}

export class MemoryExtractionJobProcessor {
  constructor(
    private readonly repository: MemoryJobProcessorRepository,
    private readonly extraction: MemoryExtractionService,
    private readonly memory: MemoryJobProcessorMemory
  ) {}

  async process(job: MemoryJobRecord, signal?: AbortSignal): Promise<{ committed: number; skipped: number }> {
    const identity = await this.repository.getWorkspaceIdentity?.()
    if (identity && identity.workspaceId !== job.sourceId) throw new Error('Memory job source does not match the active workspace.')
    const region = await this.repository.getRegion(job.regionId)
    if (region.asset.anchor.documentId !== job.documentId) throw new Error('Memory job locator does not match persisted Region document.')
    const sourceText = persistedRegionText(region)
    if (sha256(sourceText) !== job.contentHash) throw new Error('Memory job source hash is stale.')
    const extracted = await this.extraction.extract({ sourceText, connectionId: undefined, signal })
    const existing = await this.memory.listFacts()
    let committed = 0
    let skipped = 0
    for (const candidate of extracted.candidates) {
      const dedup = decideMemoryCandidateDedup(candidate, existing, { documentId: job.documentId, regionId: job.regionId })
      if (dedup.action === 'skip') {
        skipped += 1
        continue
      }
      const result = await this.memory.remember({
        layer: 'research',
        documentId: job.documentId,
        regionId: job.regionId,
        claim: candidate.claim,
        kind: candidate.kind,
        entitySlugs: candidate.entitySlugs,
        confidence: candidate.confidence,
        notability: candidate.notability ?? 'medium',
        visibility: 'source',
        evidenceLevel: 'direct_quote',
        context: candidate.evidenceQuote,
        provenance: { type: 'automatic_extraction', evidenceSha256: job.contentHash }
      })
      if (result.status === 'committed' || result.status === 'pending_reconcile') committed += 1
    }
    return { committed, skipped }
  }
}

export function persistedRegionText(region: RegionRecord): string {
  return [region.note.title, region.note.annotation, region.asset.selectedText].filter(Boolean).join('\n').trim()
}
