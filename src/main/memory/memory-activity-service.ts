/** Read-only activity projection over Memory extraction jobs; it redacts content and exposes only metadata needed for diagnostics. */
import type { MemoryActivityItem, MemoryJobRecord, MemoryJobState } from '../../shared/domain/memory'

export interface MemoryActivityJobStore {
  list(): Promise<MemoryJobRecord[]>
  counts(): Promise<Record<MemoryJobState, number>>
  retryManually(id: string): Promise<MemoryJobRecord | undefined>
  clearDerivedActivity(): Promise<number>
}

export class MemoryActivityService {
  constructor(private readonly jobs: MemoryActivityJobStore, private readonly wake: () => Promise<void> = async () => {}) {}

  async list(): Promise<MemoryActivityItem[]> {
    return (await this.jobs.list()).map(jobToActivity)
  }

  async summary(): Promise<Record<MemoryJobState, number>> {
    return await this.jobs.counts()
  }

  async retry(jobId: string): Promise<MemoryActivityItem | undefined> {
    const job = await this.jobs.retryManually(jobId)
    if (!job) throw new Error('任务状态已改变，刷新后再重试。 / Job state changed; refresh before retrying.')
    await this.wake()
    return jobToActivity(job)
  }

  async clearDerivedActivity(): Promise<{ cleared: number }> {
    return { cleared: await this.jobs.clearDerivedActivity() }
  }
}

function jobToActivity(job: MemoryJobRecord): MemoryActivityItem {
  return {
    id: job.id,
    kind: 'extraction',
    reasonCode: job.reasonCode ?? job.state,
    createdAt: job.updatedAt,
    metadata: {
      jobId: job.id,
      sourceId: job.sourceId,
      documentId: job.documentId,
      regionId: job.regionId,
      state: job.state,
      attempts: job.attempts
    }
  }
}
