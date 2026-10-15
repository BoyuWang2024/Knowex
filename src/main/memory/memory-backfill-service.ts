/** Read-only previews bind source hashes, workspace and extraction consent.
 * Starting creates one persistent batch; controls never affect ordinary jobs. */
import type { MemoryBackfillPreview, MemoryBackfillPreviewInput, MemoryBackfillRun, MemoryBackfillStartInput, MemoryExtractionSignalKind, MemorySettings } from '../../shared/domain/memory'
import { MEMORY_EXTRACTION_SIGNAL_KINDS, requiresMemoryExtractionConnection } from '../../shared/domain/memory'
import type { WorkspaceRepository } from '../storage/workspace-repository'
import type { MemorySettingsService } from './memory-settings-service'
import type { MemoryJobStore, EnqueueMemoryJobInput } from './memory-job-store'
import type { MemoryJobRunner } from './memory-job-runner'
import { decideMemoryExtractionEligibility } from './memory-eligibility'
import { persistedRegionText } from './memory-source-text'
import { shouldQueueMemorySignal } from './memory-signal-service'

interface PreviewSnapshot {
  preview: MemoryBackfillPreview
  workspacePath: string
  sourceId: string
  consent: string
  hashes: Map<string, string>
}

export class MemoryBackfillService {
  private lastPreview?: PreviewSnapshot
  private previewGeneration = 0

  constructor(
    private readonly repository: WorkspaceRepository,
    private readonly settings: MemorySettingsService,
    private readonly jobs: MemoryJobStore,
    private readonly runner: MemoryJobRunner,
    private readonly sourceId: () => Promise<string>,
    private readonly idFactory: () => string = () => `mbf_${crypto.randomUUID()}`
  ) {}

  async preview(input: MemoryBackfillPreviewInput = {}): Promise<MemoryBackfillPreview> {
    const generation = ++this.previewGeneration
    this.lastPreview = undefined
    const settings = await this.settings.getSettings()
    const preview: MemoryBackfillPreview = { id: this.idFactory(), state: 'previewed', counts: {}, items: [] }
    if (!requiresMemoryExtractionConnection(settings)) return { ...preview, counts: { consent_required: 1 } }
    const identity = await this.repository.getWorkspaceIdentity()
    const index = await this.repository.readIndex(identity.workspacePath)
    const trashed = new Set((index.trash ?? []).map(entry => entry.region.note.id))
    const kinds = new Set<MemoryExtractionSignalKind>(input.sourceKinds ?? MEMORY_EXTRACTION_SIGNAL_KINDS)
    const hashes = new Map<string, string>()
    const limit = input.limit ?? 200
    for (const region of [...index.regions].sort((a, b) => a.note.id.localeCompare(b.note.id))) {
      for (const kind of kinds) {
        if (preview.items.length >= limit) break
        const decision = decideMemoryExtractionEligibility({ kind, persisted: true, trashed: trashed.has(region.note.id), text: persistedRegionText(region, kind) })
        const enabled = shouldQueueMemorySignal(settings, kind)
        preview.items.push({ documentId: region.asset.anchor.documentId, regionId: region.note.id, kind, eligible: enabled && decision.eligible, reasonCode: enabled ? decision.reason : 'source_disabled' })
        hashes.set(`${region.note.id}:${kind}`, decision.contentHash)
      }
      if (preview.items.length >= limit) break
    }
    for (const item of preview.items) preview.counts[item.reasonCode] = (preview.counts[item.reasonCode] ?? 0) + 1
    const current = await this.repository.getWorkspaceIdentity()
    if (current.workspacePath !== identity.workspacePath || current.workspaceId !== identity.workspaceId || generation !== this.previewGeneration) throw stalePreview()
    this.lastPreview = { preview, workspacePath: identity.workspacePath, sourceId: identity.workspaceId, consent: consentKey(settings), hashes }
    return preview
  }

  async start(input: MemoryBackfillStartInput): Promise<MemoryBackfillRun> {
    const snapshot = this.lastPreview
    // Consume before the first await, so double clicks cannot create two runs.
    this.lastPreview = undefined
    if (!snapshot || snapshot.preview.id !== input.previewId) throw stalePreview()
    await this.assertSnapshot(snapshot)
    const index = await this.repository.readIndex(snapshot.workspacePath)
    const trashed = new Set((index.trash ?? []).map(entry => entry.region.note.id))
    const jobs: EnqueueMemoryJobInput[] = []
    let skipped = 0
    for (const item of snapshot.preview.items) {
      const region = index.regions.find(region => region.note.id === item.regionId)
      if (!item.eligible || !region || region.asset.anchor.documentId !== item.documentId) { skipped += 1; continue }
      const decision = decideMemoryExtractionEligibility({ kind: item.kind, persisted: true, trashed: trashed.has(item.regionId), text: persistedRegionText(region, item.kind) })
      if (!decision.eligible || decision.contentHash !== snapshot.hashes.get(`${item.regionId}:${item.kind}`)) { skipped += 1; continue }
      jobs.push({ sourceId: snapshot.sourceId, promptVersion: 'memory-extract-v1', signal: {
        id: `msig_${item.regionId}_${item.kind}`, kind: item.kind, documentId: item.documentId, regionId: item.regionId,
        contentHash: decision.contentHash, reasonCode: decision.reason, createdAt: new Date().toISOString()
      } })
    }
    await this.assertSnapshot(snapshot)
    const run = await this.jobs.backfill.create({ id: snapshot.preview.id, sourceId: snapshot.sourceId, jobs, skipped })
    await this.runner.wake()
    return run
  }

  async status(): Promise<MemoryBackfillRun> { return this.jobs.backfill.status(await this.sourceId()) }

  async pause(id: string): Promise<MemoryBackfillRun> { return this.suspend(id, 'paused') }
  async cancel(id: string): Promise<MemoryBackfillRun> { return this.suspend(id, 'cancelled') }

  async resume(id: string): Promise<MemoryBackfillRun> {
    if (!requiresMemoryExtractionConnection(await this.settings.getSettings())) throw new Error('请先恢复记忆提取设置。 / Enable extraction before resuming backfill.')
    const run = await this.jobs.backfill.control(id, await this.sourceId(), 'running')
    await this.runner.resumeBatch(id)
    return run
  }

  private async suspend(id: string, state: 'paused' | 'cancelled'): Promise<MemoryBackfillRun> {
    const sourceId = await this.sourceId()
    const run = await this.jobs.backfill.status(sourceId)
    if (run.id !== id || !['running', 'paused'].includes(run.state)) throw new Error('回填已改变，请刷新。 / Backfill changed; refresh first.')
    this.runner.suspendBatch(id)
    return this.jobs.backfill.control(id, sourceId, state)
  }

  private async assertSnapshot(snapshot: PreviewSnapshot): Promise<void> {
    const identity = await this.repository.getWorkspaceIdentity()
    const settings = await this.settings.getSettings()
    if (identity.workspacePath !== snapshot.workspacePath || identity.workspaceId !== snapshot.sourceId || consentKey(settings) !== snapshot.consent || !requiresMemoryExtractionConnection(settings)) throw stalePreview()
  }
}

function consentKey(settings: MemorySettings): string {
  return JSON.stringify([settings.enabled, settings.extractionConnectionId, settings.backgroundExtraction])
}
function stalePreview(): Error { return new Error('工作区、授权或预览已改变，请重新预览。 / Workspace, consent or preview changed; preview again.') }
