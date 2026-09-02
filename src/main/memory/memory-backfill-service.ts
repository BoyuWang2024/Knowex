/** Backfill planner for Memory extraction; preview is read-only and explicit start only queues locator jobs for eligible persisted sources. */
import type { MemoryBackfillPreview, MemoryBackfillPreviewInput, MemoryBackfillRun, MemoryBackfillStartInput, MemoryExtractionSignalKind, MemorySignal } from '../../shared/domain/memory'
import type { RegionRecord } from '../../shared/domain/models'
import type { WorkspaceRepository } from '../storage/workspace-repository'
import type { MemorySettingsService } from './memory-settings-service'
import type { MemoryJobStore } from './memory-job-store'
import type { MemoryJobRunner } from './memory-job-runner'
import { decideMemoryExtractionEligibility } from './memory-eligibility'

export class MemoryBackfillService {
  private lastPreview?: MemoryBackfillPreview
  private state: MemoryBackfillRun = { id: 'backfill_idle', state: 'idle', queued: 0, skipped: 0 }

  constructor(
    private readonly repository: WorkspaceRepository,
    private readonly settings: MemorySettingsService,
    private readonly jobs: MemoryJobStore,
    private readonly runner: MemoryJobRunner,
    private readonly sourceId: () => Promise<string>,
    private readonly idFactory: () => string = () => `mbf_${crypto.randomUUID()}`
  ) {}

  async preview(input: MemoryBackfillPreviewInput = {}): Promise<MemoryBackfillPreview> {
    const settings = await this.settings.getSettings()
    const sourceKinds = new Set<MemoryExtractionSignalKind>(input.sourceKinds ?? ['annotation', 'saved_conversation', 'zotero_import'])
    const limit = input.limit ?? 200
    const items: MemoryBackfillPreview['items'] = []
    if (!settings.enabled || !settings.backgroundExtraction.enabled || settings.backgroundExtraction.paused || !settings.extractionConnectionId) {
      this.lastPreview = { id: this.idFactory(), state: 'previewed', counts: { consent_required: 1 }, items: [] }
      return this.lastPreview
    }
    const index = await this.repository.readIndex()
    const trashedIds = new Set((index.trash ?? []).map((entry) => entry.region.note.id))
    for (const region of [...index.regions].sort((a, b) => a.note.id.localeCompare(b.note.id))) {
      if (items.length >= limit) break
      for (const kind of sourceKinds) {
        const text = sourceTextFor(kind, region)
        const decision = decideMemoryExtractionEligibility({ kind, persisted: true, trashed: trashedIds.has(region.note.id), text })
        items.push({ documentId: region.asset.anchor.documentId, regionId: region.note.id, kind, reasonCode: decision.reason, eligible: decision.eligible })
        if (items.length >= limit) break
      }
    }
    this.lastPreview = { id: this.idFactory(), state: 'previewed', counts: countByReason(items), items }
    return this.lastPreview
  }

  async start(input: MemoryBackfillStartInput): Promise<MemoryBackfillRun> {
    const preview = this.lastPreview?.id === input.previewId ? this.lastPreview : await this.preview(input)
    const sourceId = await this.sourceId()
    let queued = 0
    let skipped = 0
    for (const item of preview.items) {
      if (!item.eligible) {
        skipped += 1
        continue
      }
      const region = await this.repository.getRegion(item.regionId)
      const text = sourceTextFor(item.kind, region)
      const decision = decideMemoryExtractionEligibility({ kind: item.kind, persisted: true, text })
      if (!decision.eligible) {
        skipped += 1
        continue
      }
      const signal: MemorySignal = {
        id: `msig_${item.regionId}_${item.kind}`,
        kind: item.kind,
        documentId: item.documentId,
        regionId: item.regionId,
        contentHash: decision.contentHash,
        reasonCode: decision.reason,
        createdAt: new Date().toISOString()
      }
      await this.jobs.enqueue({ signal, sourceId, promptVersion: 'memory-extract-v1' })
      queued += 1
    }
    this.state = { id: preview.id, state: 'running', queued, skipped }
    await this.runner.wake()
    return this.state
  }

  async pause(): Promise<MemoryBackfillRun> {
    this.state = { ...this.state, state: 'paused' }
    return this.state
  }

  async cancel(): Promise<MemoryBackfillRun> {
    this.state = { ...this.state, state: 'cancelled' }
    return this.state
  }
}

function sourceTextFor(kind: MemoryExtractionSignalKind, region: RegionRecord): string {
  if (kind === 'saved_conversation') return region.note.conversation.map((message) => `${message.role}: ${message.content}`).join('\n')
  return [region.note.title, region.note.annotation, region.asset.selectedText].filter(Boolean).join('\n')
}

function countByReason(items: MemoryBackfillPreview['items']): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const item of items) counts[item.reasonCode] = (counts[item.reasonCode] ?? 0) + 1
  return counts
}
