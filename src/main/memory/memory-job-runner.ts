/** In-process Memory extraction queue runner; it is paused by default and only drains jobs after the lifecycle gate explicitly starts or resumes it. */
import type { MemoryJobRecord } from '../../shared/domain/memory'

export interface MemoryJobRunnerStore {
  recoverInterrupted(): Promise<number>
  claim(limit: number, excludedRegionIds?: string[], sourceId?: string): Promise<MemoryJobRecord[]>
  complete(id: string): Promise<MemoryJobRecord | undefined>
  retry(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined>
  block(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined>
  release(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined>
}

export interface MemoryJobProcessor {
  process(job: MemoryJobRecord, signal: AbortSignal): Promise<unknown>
}

export interface MemoryJobRunnerOptions {
  store: MemoryJobRunnerStore
  processor: MemoryJobProcessor
  globalConcurrency?: number
  perRegionConcurrency?: number
  drainTimeoutMs?: number
  sourceId?: () => Promise<string | undefined>
  beforeResume?: () => Promise<void>
}

export class MemoryProviderUnavailableError extends Error {
  readonly code = 'PROVIDER_UNAVAILABLE'
}

export class MemoryExtractionPausedError extends Error {
  readonly code = 'EXTRACTION_PAUSED'
}

export class MemoryJobRunner {
  private paused = true
  private disposed = false
  private pumping?: Promise<void>
  private recovery?: Promise<number>
  private resuming?: Promise<void>
  private lifecycleRevision = 0
  private wakeRequested = false
  private readonly suspendedBatches = new Set<string>()
  private readonly active = new Map<string, { job: MemoryJobRecord; controller: AbortController; done: Promise<void> }>()

  constructor(private readonly options: MemoryJobRunnerOptions) {}

  async start(): Promise<void> {
    await this.resume()
  }

  pause(): void {
    this.lifecycleRevision += 1
    this.paused = true
    for (const entry of this.active.values()) entry.controller.abort(new MemoryExtractionPausedError('Memory extraction paused.'))
  }

  suspendBatch(batchId: string): void {
    this.suspendedBatches.add(batchId)
    for (const entry of this.active.values()) if (entry.job.batchId === batchId) entry.controller.abort(new MemoryExtractionPausedError('Backfill suspended.'))
  }

  async resumeBatch(batchId: string): Promise<void> {
    this.suspendedBatches.delete(batchId)
    await this.wake()
  }

  async resume(): Promise<void> {
    if (this.disposed) return
    const revision = ++this.lifecycleRevision
    this.paused = true
    // Serialize recovery without allowing a late receipt to undo pause/dispose.
    const previous = this.resuming
    const preparing = (async () => {
      await previous?.catch(() => undefined)
      if (!this.disposed && revision === this.lifecycleRevision) await this.options.beforeResume?.()
    })()
    this.resuming = preparing
    try { await preparing } finally { if (this.resuming === preparing) this.resuming = undefined }
    if (this.disposed || revision !== this.lifecycleRevision) return
    this.paused = false
    await this.wake()
  }

  async wake(): Promise<void> {
    if (this.paused || this.disposed) return
    this.wakeRequested = true
    if (!this.pumping) this.pumping = this.pump().finally(() => { this.pumping = undefined })
    await this.pumping
  }

  private async pump(): Promise<void> {
    // Recover once even when extraction was disabled at boot and enabled later.
    this.recovery ??= this.options.store.recoverInterrupted().catch(error => { this.recovery = undefined; throw error })
    await this.recovery
    do {
      this.wakeRequested = false
      if (this.paused || this.disposed) return
      const available = (this.options.globalConcurrency ?? 2) - this.active.size
      if (available <= 0) return
      const sourceId = await this.options.sourceId?.()
      if (this.options.sourceId && !sourceId) return
      const excluded = [...this.active.values()].filter(entry => this.activeRegionCount(entry.job.regionId) >= (this.options.perRegionConcurrency ?? 1)).map(entry => entry.job.regionId)
      const jobs = await this.options.store.claim(available, excluded, sourceId)
      for (const job of jobs) {
        if (this.paused || this.disposed || (job.batchId && this.suspendedBatches.has(job.batchId))) {
          await this.options.store.release(job.id, 'extraction_paused')
        } else if (this.activeRegionCount(job.regionId) >= (this.options.perRegionConcurrency ?? 1)) {
          await this.options.store.release(job.id, 'per_source_concurrency')
        } else this.run(job)
      }
    } while (this.wakeRequested && !this.paused && !this.disposed)
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.lifecycleRevision += 1
    await this.resuming?.catch(() => undefined)
    await this.pumping
    const timeoutMs = this.options.drainTimeoutMs ?? 5000
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        Promise.all([...this.active.values()].map((entry) => entry.done)),
        new Promise<void>((resolve) => { timer = setTimeout(resolve, timeoutMs) })
      ])
    } finally { clearTimeout(timer) }
    for (const entry of this.active.values()) entry.controller.abort()
    // The abort race below settles even when an external provider ignores its
    // signal. Finish lease writes before the shared database owners close it.
    await Promise.all([...this.active.values()].map(entry => entry.done))
  }

  activeCount(): number {
    return this.active.size
  }

  private run(job: MemoryJobRecord): void {
    const controller = new AbortController()
    let onAbort!: () => void
    const aborted = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(controller.signal.reason)
      controller.signal.addEventListener('abort', onAbort, { once: true })
    })
    const processing = Promise.resolve().then(() => { controller.signal.throwIfAborted(); return this.options.processor.process(job, controller.signal) })
    const done = Promise.race([processing, aborted])
      .then(async () => { controller.signal.throwIfAborted(); await this.options.store.complete(job.id) })
      .catch((error) => {
        if (controller.signal.aborted) return this.options.store.release(job.id, 'extraction_paused').then(() => undefined)
        if (error instanceof MemoryExtractionPausedError || error?.code === 'EXTRACTION_PAUSED') return this.options.store.block(job.id, 'extraction_paused').then(() => undefined)
        if (error instanceof MemoryProviderUnavailableError || error?.code === 'PROVIDER_UNAVAILABLE') return this.options.store.block(job.id, 'provider_unavailable').then(() => undefined)
        return this.options.store.retry(job.id, 'processor_error').then(() => undefined)
      })
      .catch(error => console.warn('Memory job transition failed:', error))
      .finally(() => {
        controller.signal.removeEventListener('abort', onAbort)
        this.active.delete(job.id)
        if (!this.paused && !this.disposed) void this.wake().catch(error => console.warn('Memory queue wake failed:', error))
      })
    this.active.set(job.id, { job, controller, done })
  }

  private activeRegionCount(regionId: string): number {
    return [...this.active.values()].filter((entry) => entry.job.regionId === regionId).length
  }
}
