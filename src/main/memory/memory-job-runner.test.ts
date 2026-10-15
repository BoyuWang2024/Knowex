/** Runner lifecycle regressions use deferred claims/providers so overlapping
 * wakes, pauses and shutdown are tested without timing assumptions. */
import { describe, expect, it, vi } from 'vitest'
import type { MemoryJobRecord } from '../../shared/domain/memory'
import { MemoryJobRunner, MemoryProviderUnavailableError } from './memory-job-runner'

describe('MemoryJobRunner', () => {
  it('prepares blocked jobs only on explicit resume, before claiming any work', async () => {
    const store = fakeStore([])
    let ready!: () => void
    const beforeResume = vi.fn(() => new Promise<void>(resolve => { ready = resolve }))
    const runner = new MemoryJobRunner({ store, beforeResume, processor: { process: vi.fn(async () => {}) } })
    const pending = runner.resume()
    await vi.waitFor(() => expect(beforeResume).toHaveBeenCalledOnce())
    await runner.wake()
    expect(store.claim).not.toHaveBeenCalled()
    ready()
    await pending
    expect(store.claim).toHaveBeenCalledOnce()
    await runner.wake()
    expect(beforeResume).toHaveBeenCalledOnce()
    await runner.dispose()
  })

  it('keeps a newer pause effective while resume preparation is still pending', async () => {
    const store = fakeStore([job('1', 'a')])
    let ready!: () => void
    const beforeResume = vi.fn(() => new Promise<void>(resolve => { ready = resolve }))
    const runner = new MemoryJobRunner({ store, beforeResume, processor: { process: vi.fn(async () => {}) } })
    const pending = runner.resume()
    await vi.waitFor(() => expect(beforeResume).toHaveBeenCalledOnce())
    runner.pause()
    ready()
    await pending
    await runner.wake()
    expect(store.claim).not.toHaveBeenCalled()
    await runner.dispose()
  })

  it('suspends one batch even if its provider ignores abort, without stopping ordinary work', async () => {
    const batch = { ...job('batch', 'batch-region'), batchId: 'batch-1' }
    const store = fakeStore([batch, job('ordinary', 'other-region')])
    const signals = new Map<string, AbortSignal>()
    let finishOrdinary!: () => void
    const runner = new MemoryJobRunner({ store, processor: { process: vi.fn((current, signal) => {
      signals.set(current.id, signal)
      return new Promise<void>(resolve => { if (current.id === 'ordinary') finishOrdinary = resolve })
    }) } })
    await runner.resume()
    runner.suspendBatch('batch-1')
    expect(signals.get('batch')!.aborted).toBe(true)
    expect(signals.get('ordinary')!.aborted).toBe(false)
    await vi.waitFor(() => expect(store.release).toHaveBeenCalledWith('batch', 'extraction_paused'))
    expect(runner.activeCount()).toBe(1)
    finishOrdinary()
    await runner.dispose()
    expect(store.complete).toHaveBeenCalledWith('ordinary')
    expect(runner.activeCount()).toBe(0)
  })

  it('keeps recovery failures paused and allows a later explicit resume to retry', async () => {
    const store = fakeStore([])
    const beforeResume = vi.fn().mockRejectedValueOnce(new Error('database unavailable')).mockResolvedValueOnce(undefined)
    const runner = new MemoryJobRunner({ store, beforeResume, processor: { process: vi.fn(async () => {}) } })
    await expect(runner.resume()).rejects.toThrow('database unavailable')
    await runner.wake()
    expect(store.claim).not.toHaveBeenCalled()
    await runner.resume()
    expect(store.claim).toHaveBeenCalledOnce()
    await runner.dispose()
  })

  it('drains pending recovery before disposal without claiming more work', async () => {
    const store = fakeStore([])
    let ready!: () => void
    const beforeResume = vi.fn(() => new Promise<void>(resolve => { ready = resolve }))
    const runner = new MemoryJobRunner({ store, beforeResume, processor: { process: vi.fn(async () => {}) } })
    const pending = runner.resume()
    await vi.waitFor(() => expect(beforeResume).toHaveBeenCalledOnce())
    let disposed = false
    const closing = runner.dispose().then(() => { disposed = true })
    await Promise.resolve()
    expect(disposed).toBe(false)
    ready()
    await Promise.all([closing, pending])
    expect(store.claim).not.toHaveBeenCalled()
    expect(disposed).toBe(true)
  })

  it('coalesces simultaneous wake requests instead of overclaiming capacity', async () => {
    const store = fakeStore([])
    let releaseClaim!: (jobs: MemoryJobRecord[]) => void
    store.claim.mockImplementationOnce(() => new Promise(resolve => { releaseClaim = resolve }))
    const processor = { process: vi.fn(async () => {}) }
    const runner = new MemoryJobRunner({ store, processor })
    const first = runner.resume()
    await vi.waitFor(() => expect(store.claim).toHaveBeenCalledOnce())
    const second = runner.wake()
    expect(store.claim).toHaveBeenCalledOnce()
    releaseClaim([])
    await Promise.all([first, second])
    await runner.dispose()
  })

  it('does not launch a job whose claim finishes after pause', async () => {
    const store = fakeStore([])
    let releaseClaim!: (jobs: MemoryJobRecord[]) => void
    store.claim.mockImplementationOnce(() => new Promise(resolve => { releaseClaim = resolve }))
    const processor = { process: vi.fn(async () => {}) }
    const runner = new MemoryJobRunner({ store, processor })
    const pending = runner.resume()
    await vi.waitFor(() => expect(store.claim).toHaveBeenCalledOnce())
    runner.pause()
    releaseClaim([job('1', 'a')])
    await pending
    expect(processor.process).not.toHaveBeenCalled()
    await runner.dispose()
  })

  it('recovers interrupted work when enabled for the first time after startup', async () => {
    const store = fakeStore([])
    const runner = new MemoryJobRunner({ store, processor: { process: vi.fn(async () => {}) } })
    await runner.resume()
    await runner.resume()
    expect(store.recoverInterrupted).toHaveBeenCalledOnce()
    await runner.dispose()
  })

  it('aborts active work when paused', async () => {
    const store = fakeStore([job('1', 'a')])
    let signal!: AbortSignal
    const runner = new MemoryJobRunner({ store, drainTimeoutMs: 1, processor: { process: vi.fn(async (_job, currentSignal) => {
      signal = currentSignal
      await new Promise<void>(resolve => currentSignal.addEventListener('abort', () => resolve(), { once: true }))
    }) } })
    await runner.resume()
    runner.pause()
    expect(signal.aborted).toBe(true)
    await runner.dispose()
  })

  it('runs jobs with global concurrency 2 and per-Region concurrency 1', async () => {
    const store = fakeStore([job('1', 'region-a'), job('2', 'region-a'), job('3', 'region-b')])
    const release: Array<() => void> = []
    const processor = {
      process: vi.fn(async () => new Promise<void>((resolve) => release.push(resolve)))
    }
    const runner = new MemoryJobRunner({ store, processor, globalConcurrency: 2, perRegionConcurrency: 1 })

    await runner.start()

    expect(processor.process).toHaveBeenCalledTimes(1)
    expect(store.release).toHaveBeenCalledWith('2', 'per_source_concurrency')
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
    block: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined)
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
