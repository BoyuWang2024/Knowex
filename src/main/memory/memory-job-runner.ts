/** In-process Memory extraction queue runner; it is paused by default and only drains jobs after the lifecycle gate explicitly starts or resumes it. */
import type { MemoryJobRecord } from '../../shared/domain/memory'

export interface MemoryJobRunnerStore {
  recoverInterrupted(): Promise<number>
  claim(limit: number): Promise<MemoryJobRecord[]>
  complete(id: string): Promise<MemoryJobRecord | undefined>
  retry(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined>
  block(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined>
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
}

export class MemoryProviderUnavailableError extends Error {
  readonly code = 'PROVIDER_UNAVAILABLE'
}

export class MemoryJobRunner {
  private paused = true
  private disposed = false
  private draining = false
  private readonly active = new Map<string, { job: MemoryJobRecord; controller: AbortController; done: Promise<void> }>()

  constructor(private readonly options: MemoryJobRunnerOptions) {}

  async start(): Promise<void> {
    await this.options.store.recoverInterrupted()
    this.paused = false
    await this.wake()
  }

  pause(): void {
    this.paused = true
  }

  async resume(): Promise<void> {
    if (this.disposed) return
    this.paused = false
    await this.wake()
  }

  async wake(): Promise<void> {
    if (this.paused || this.disposed || this.draining) return
    const available = (this.options.globalConcurrency ?? 2) - this.active.size
    if (available <= 0) return
    const jobs = await this.options.store.claim(available)
    for (const job of jobs) {
      if (this.active.size >= (this.options.globalConcurrency ?? 2)) break
      if (this.activeRegionCount(job.regionId) >= (this.options.perRegionConcurrency ?? 1)) {
        await this.options.store.retry(job.id, 'per_source_concurrency')
        continue
      }
      this.run(job)
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.draining = true
    const timeoutMs = this.options.drainTimeoutMs ?? 5000
    await Promise.race([
      Promise.all([...this.active.values()].map((entry) => entry.done)),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))
    ])
    for (const entry of this.active.values()) entry.controller.abort()
  }

  activeCount(): number {
    return this.active.size
  }

  private run(job: MemoryJobRecord): void {
    const controller = new AbortController()
    const done = this.options.processor.process(job, controller.signal)
      .then(async () => { await this.options.store.complete(job.id) })
      .catch((error) => {
        if (error instanceof MemoryProviderUnavailableError || error?.code === 'PROVIDER_UNAVAILABLE') return this.options.store.block(job.id, 'provider_unavailable').then(() => undefined)
        return this.options.store.retry(job.id, 'processor_error').then(() => undefined)
      })
      .finally(() => {
        this.active.delete(job.id)
        if (!this.paused && !this.disposed) void this.wake()
      })
    this.active.set(job.id, { job, controller, done })
  }

  private activeRegionCount(regionId: string): number {
    return [...this.active.values()].filter((entry) => entry.job.regionId === regionId).length
  }
}
