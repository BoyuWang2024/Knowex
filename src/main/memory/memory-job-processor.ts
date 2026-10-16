/** Rehydrates Memory extraction jobs from persisted Regions; stale hashes or workspace-source mismatches are rejected before any AI call. */
import type { RegionRecord } from '../../shared/domain/models'
import type { MemoryFact, MemoryJobRecord, MemoryMutationResult, RememberMemoryInput } from '../../shared/domain/memory'
import type { MemoryExtractionService } from './memory-extraction-service'
import { decideMemoryCandidateDedup, normalizeMemoryClaim } from './memory-dedup'
import { sha256 } from './memory-eligibility'
import { persistedRegionText } from './memory-source-text'
import { shouldQueueMemorySignal } from './memory-signal-service'
import type { MemorySettingsService } from './memory-settings-service'
import type { MemorySettings } from '../../shared/domain/memory'
import { MemoryProviderUnavailableError, MemoryExtractionPausedError } from './memory-job-runner'

export { persistedRegionText } from './memory-source-text'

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
    private readonly memory: MemoryJobProcessorMemory,
    private readonly settings: Pick<MemorySettingsService, 'getSettings'>
  ) {}

  async process(job: MemoryJobRecord, signal?: AbortSignal): Promise<{ committed: number; skipped: number }> {
    signal?.throwIfAborted()
    const sourceText = await this.readSource(job)
    const settings = await this.assertRunnable(job, signal)
    const extracted = await this.extraction.extract({ sourceText, connectionId: settings.extractionConnectionId, inference: settings.extractionInference, signal })
    // Sources and opt-in settings can change while the external request is running.
    // A late response must not write into a new workspace or a cancelled job.
    await this.assertRunnable(job, signal)
    await this.readSource(job)
    const existing = await this.memory.listFacts()
    let committed = 0
    let skipped = 0
    const accepted = new Set<string>()
    for (const candidate of extracted.candidates) {
      await this.assertRunnable(job, signal)
      const key = `${candidate.kind}:${normalizeMemoryClaim(candidate.claim)}`
      const dedup = decideMemoryCandidateDedup(candidate, existing, { sourceId: job.sourceId, documentId: job.documentId, regionId: job.regionId })
      if (dedup.action === 'skip' || accepted.has(key)) {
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
      if (result.deduplicated) { skipped += 1; accepted.add(key) }
      else if (result.status === 'committed' || result.status === 'pending_reconcile') { committed += 1; accepted.add(key) }
    }
    return { committed, skipped }
  }

  private async assertRunnable(job: MemoryJobRecord, signal?: AbortSignal): Promise<MemorySettings> {
    signal?.throwIfAborted()
    const settings = await this.settings.getSettings()
    signal?.throwIfAborted()
    if (!settings.extractionConnectionId) throw new MemoryProviderUnavailableError('Select a Memory extraction connection.')
    if (!shouldQueueMemorySignal(settings, job.kind)) throw new MemoryExtractionPausedError('Memory extraction is paused for this source.')
    return settings
  }

  private async readSource(job: MemoryJobRecord): Promise<string> {
    const identity = await this.repository.getWorkspaceIdentity?.()
    if (identity && identity.workspaceId !== job.sourceId) throw new Error('Memory job source does not match the active workspace.')
    const region = await this.repository.getRegion(job.regionId)
    if (region.asset.anchor.documentId !== job.documentId) throw new Error('Memory job locator does not match persisted Region document.')
    const text = persistedRegionText(region, job.kind)
    if (sha256(text) !== job.contentHash) throw new Error('Memory job source hash is stale.')
    return text
  }
}
