import { describe, expect, it, vi } from 'vitest'
import type { MemoryJobRecord } from '../../shared/domain/memory'
import { MemoryJobRunner, MemoryProviderUnavailableError } from './memory-job-runner'

describe('MemoryJobRunner', () => {
  it('runs jobs with global concurrency 2 and per-Region concurrency 1', async () => {
    const store = fakeStore([job('1', 'region-a'), job('2', 'region-a'), job('3', 'region-b')])
    const release: Array<() => void> = []
    const processor = {
      process: vi.fn(async () => new Promise<void>((resolve) => release.push(resolve)))
    }
    const runner = new MemoryJobRunner({ store, processor, globalConcurrency: 2, perRegionConcurrency: 1 })

    await runner.start()

    expect(processor.process).toHaveBeenCalledTimes(1)
    expect(store.retry).toHaveBeenCalledWith('2', 'per_source_concurrency')
    release.splice(0).forEach((resolve) => resolve())
    await vi.waitFor(() => expect(store.complete).toHaveBeenCalledWith('1'))
  })

  it('pauses, resumes, retries processor failures, and blocks provider unavailable jobs', async () => {
    const store = fakeStore([job('1', 'a'), job('2', 'b')])
    const processor = {
      process: vi.fn()
        .mockRejectedValueOnce(new Error('temporary'))
        .mockRejectedValueOnce(new MemoryProviderUnavailableError('offline'))
    }
    const runner = new MemoryJobRunner({ store, processor })
    runner.pause()
    await runner.wake()
    expect(processor.process).not.toHaveBeenCalled()

    await runner.resume()
    await vi.waitFor(() => expect(store.retry).toHaveBeenCalledWith('1', 'processor_error'))
    await vi.waitFor(() => expect(store.block).toHaveBeenCalledWith('2', 'provider_unavailable'))
  })

  it('recovers interrupted jobs on start and aborts long running jobs after drain timeout', async () => {
    const store = fakeStore([job('1', 'a')])
    const aborted = vi.fn()
    const processor = {
      process: vi.fn((_job: MemoryJobRecord, signal: AbortSignal) => new Promise<void>((resolve) => {
        signal.addEventListener('abort', () => {
          aborted()
          resolve()
        })
      }))
    }
    const runner = new MemoryJobRunner({ store, processor, drainTimeoutMs: 1 })

    await runner.start()
    expect(store.recoverInterrupted).toHaveBeenCalledOnce()
    await runner.dispose()

    expect(aborted).toHaveBeenCalledOnce()
  })
})

function fakeStore(initial: MemoryJobRecord[]) {
  const queue = [...initial]
  return {
    recoverInterrupted: vi.fn(async () => 0),
    claim: vi.fn(async (limit: number) => queue.splice(0, limit)),
    complete: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
    block: vi.fn(async () => undefined)
  }
}

function job(id: string, regionId: string): MemoryJobRecord {
  return {
    id,
    kind: 'annotation',
    sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
    documentId: 'doc-1',
    regionId,
    contentHash: 'a'.repeat(64),
    promptVersion: 'extract-v1',
    idempotencyKey: `extract-v1:${id}`,
    state: 'queued',
    attempts: 0,
    updatedAt: '2026-08-11T00:00:00.000Z'
  }
}
