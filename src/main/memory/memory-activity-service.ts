/** Read-only activity projection over Memory extraction jobs; it redacts content and exposes only metadata needed for diagnostics. */
import type { MemoryActivityItem, MemoryJobRecord, MemoryJobState } from '../../shared/domain/memory'

export interface MemoryActivityJobStore {
  list(): Promise<MemoryJobRecord[]>
  counts(): Promise<Record<MemoryJobState, number>>
  retry(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined>
  clearDerivedActivity(): Promise<number>
}

export class MemoryActivityService {
  constructor(private readonly jobs: MemoryActivityJobStore) {}

  async list(): Promise<MemoryActivityItem[]> {
    return (await this.jobs.list()).map(jobToActivity)
  }

  async summary(): Promise<Record<MemoryJobState, number>> {
    return await this.jobs.counts()
  }

  async retry(jobId: string): Promise<MemoryActivityItem | undefined> {
    const job = await this.jobs.retry(jobId, 'manual_retry')
    return job ? jobToActivity(job) : undefined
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
