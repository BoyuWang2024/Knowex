/** Real queue persistence tests cover atomic claims, workspace isolation and
 * bounded retries; database behavior is never replaced by a mock. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MemorySignal } from '../../shared/domain/memory'
import { MemoryJobStore, type MemoryJobStoreOptions } from './memory-job-store'
import { openPglite } from './pglite-runtime'

const roots: string[] = []
const brainId = 'brain_123e4567-e89b-12d3-a456-426614174000'
const sourceId = 'ws_123e4567-e89b-12d3-a456-426614174000'
let nextId = 0

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('MemoryJobStore', () => {
  it('publishes activity changes after durable queue mutations, never on reads', async () => {
    const changes = { publish: vi.fn() }
    await withStore(async store => {
      const job = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      expect(changes.publish).toHaveBeenCalledExactlyOnceWith('activity')
      changes.publish.mockClear()
      await store.list(); await store.get(job.id); await store.counts()
      expect(changes.publish).not.toHaveBeenCalled()
      await store.claim()
      expect(changes.publish).toHaveBeenCalledOnce()
      changes.publish.mockClear()
      await store.complete(job.id)
      expect(changes.publish).toHaveBeenCalledOnce()
      expect(await store.get(job.id)).toMatchObject({ state: 'succeeded' })
      changes.publish.mockClear()
      await store.clearDerivedActivity()
      expect(changes.publish).toHaveBeenCalledOnce()
    }, { changes })
  }, 60_000)

  it('publishes batch controls after commit and stays quiet when a foreign control is rejected', async () => {
    const changes = { publish: vi.fn() }
    await withStore(async store => {
      await store.backfill.create({ id: 'event-batch', sourceId, skipped: 0, jobs: [{ signal: signal(), sourceId, promptVersion: 'extract-v1' }] })
      expect(changes.publish).toHaveBeenCalledExactlyOnceWith('activity')
      changes.publish.mockClear()
      await expect(store.backfill.control('event-batch', 'ws_foreign', 'cancelled')).rejects.toThrow()
      await store.backfill.status(sourceId)
      expect(changes.publish).not.toHaveBeenCalled()
      await store.backfill.control('event-batch', sourceId, 'paused')
      expect(changes.publish).toHaveBeenCalledOnce()
      expect(await store.backfill.status(sourceId)).toMatchObject({ state: 'paused' })
    }, { changes })
  }, 60_000)
  it('keeps a fully blocked backfill active and controllable instead of reporting completion', async () => {
    await withStore(async store => {
      await store.backfill.create({ id: 'blocked-batch', sourceId, skipped: 0, jobs: [{ signal: signal(), sourceId, promptVersion: 'extract-v1' }] })
      const [job] = await store.claim(1, [], sourceId)
      await store.block(job.id, 'provider_unavailable')
      expect(await store.backfill.status(sourceId)).toMatchObject({ state: 'running', counts: { blocked: 1 } })
      await expect(store.backfill.create({ id: 'duplicate-batch', sourceId, skipped: 0, jobs: [] })).rejects.toThrow(/existing backfill/)
      expect(await store.backfill.control('blocked-batch', sourceId, 'paused')).toMatchObject({ state: 'paused' })
      expect(await store.get(job.id)).toMatchObject({ attempts: 0 })
      expect(await store.backfill.control('blocked-batch', sourceId, 'running')).toMatchObject({ state: 'running' })
      expect(await store.claim(1, [], sourceId)).toMatchObject([{ id: job.id }])
      await store.block(job.id, 'provider_unavailable')
      expect(await store.backfill.control('blocked-batch', sourceId, 'cancelled')).toMatchObject({ state: 'cancelled' })
    })
  }, 60_000)

  it('recovers blocked running backfill jobs without detaching them from their batch', async () => {
    await withStore(async store => {
      await store.backfill.create({ id: 'recoverable-batch', sourceId, skipped: 0, jobs: [{ signal: signal(), sourceId, promptVersion: 'extract-v1' }] })
      const [job] = await store.claim(1, [], sourceId)
      await store.block(job.id, 'provider_unavailable')
      expect(await store.resumeBlocked(sourceId, ['annotation'])).toBe(1)
      expect(await store.get(job.id)).toMatchObject({ state: 'queued', batchId: 'recoverable-batch', attempts: 0 })
      await store.backfill.control('recoverable-batch', sourceId, 'cancelled')
      expect(await store.resumeBlocked(sourceId, ['annotation'])).toBe(0)
      expect(await store.claim(1, [], sourceId)).toEqual([])
    })
  }, 60_000)

  it('resumes only recoverable blocked jobs in enabled sources and running batches', async () => {
    await withStore(async store => {
      const add = async (id: string, kind: MemorySignal['kind'] = 'annotation', source = sourceId) =>
        store.enqueue({ signal: { ...signal(), regionId: id, kind }, sourceId: source, promptVersion: 'extract-v1' })
      const ordinary = await add('ordinary')
      const unavailable = await add('unavailable')
      const unknown = await add('unknown')
      const disabled = await add('disabled', 'saved_conversation')
      const foreign = await add('foreign', 'annotation', 'ws_other')
      const succeeded = await add('succeeded')
      const exhausted = await add('exhausted')
      await store.claim(20)
      await store.retry(ordinary.id, 'processor_error')
      await store.claim(20)
      await store.block(ordinary.id, 'extraction_paused')
      await store.block(unavailable.id, 'provider_unavailable')
      await store.block(unknown.id, 'unsupported_source')
      await store.block(disabled.id, 'extraction_paused')
      await store.block(foreign.id, 'extraction_paused')
      await store.complete(succeeded.id)
      for (let attempt = 0; attempt < 3; attempt++) {
        await store.retry(exhausted.id, 'processor_error')
        await store.claim(20)
      }
      await store.backfill.create({ id: 'paused-batch', sourceId, skipped: 0, jobs: [{ signal: { ...signal(), regionId: 'paused' }, sourceId, promptVersion: 'extract-v1' }] })
      const [paused] = await store.claim(20)
      await store.block(paused.id, 'extraction_paused')
      await store.backfill.control('paused-batch', sourceId, 'paused')
      expect(await store.resumeBlocked(sourceId, ['annotation'])).toBe(2)
      expect(await store.get(ordinary.id)).toMatchObject({ state: 'queued', attempts: 1, reasonCode: 'extraction_resumed' })
      expect(await store.get(unavailable.id)).toMatchObject({ state: 'queued', attempts: 0 })
      expect(await store.get(unknown.id)).toMatchObject({ state: 'blocked' })
      expect(await store.get(disabled.id)).toMatchObject({ state: 'blocked' })
      expect(await store.get(foreign.id)).toMatchObject({ state: 'blocked' })
      expect(await store.get(succeeded.id)).toMatchObject({ state: 'succeeded' })
      expect(await store.get(exhausted.id)).toMatchObject({ state: 'dead', attempts: 3 })
      expect(await store.get(paused.id)).toMatchObject({ state: 'paused' })
      expect(await store.resumeBlocked(sourceId, ['annotation'])).toBe(0)
      expect(await store.resumeBlocked(sourceId, [])).toBe(0)
    })
  }, 60_000)

  it('persists batch controls, skips existing jobs and isolates ordinary jobs and other workspaces', async () => {
    await withStore(async store => {
      const existing = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      const batch = await store.backfill.create({ id: 'batch-1', sourceId, skipped: 2, jobs: [
        { signal: signal(), sourceId, promptVersion: 'extract-v1' },
        { signal: { ...signal(), regionId: 'batch-note' }, sourceId, promptVersion: 'extract-v1' }
      ] })
      expect(batch).toMatchObject({ queued: 1, skipped: 3, state: 'running' })
      await store.claim(2)
      await store.backfill.control('batch-1', sourceId, 'paused')
      const owned = (await store.list()).find(job => job.regionId === 'batch-note')!
      expect(owned).toMatchObject({ state: 'paused', attempts: 0, batchId: 'batch-1' })
      expect(await store.get(existing.id)).toMatchObject({ state: 'running', attempts: 1 })
      await store.complete(owned.id)
      await store.retry(owned.id, 'late_error')
      expect(await store.get(owned.id)).toMatchObject({ state: 'paused', attempts: 0 })
      await store.close()
      expect(await store.backfill.status(sourceId)).toMatchObject({ id: 'batch-1', state: 'paused', queued: 1 })
      await expect(store.backfill.control('batch-1', 'ws_other', 'cancelled')).rejects.toThrow()
      await store.backfill.control('batch-1', sourceId, 'running')
      expect(await store.claim(1, [], sourceId)).toMatchObject([{ id: owned.id }])
      await store.backfill.control('batch-1', sourceId, 'cancelled')
      await store.release(owned.id, 'late_abort')
      expect(await store.get(owned.id)).toMatchObject({ state: 'cancelled' })
      expect(await store.backfill.status(sourceId)).toMatchObject({ state: 'cancelled' })
    })
  }, 60_000)

  it('manual retry resets exhausted attempts without requeueing active or successful jobs', async () => {
    await withStore(async store => {
      const job = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await store.claim()
        await store.retry(job.id, 'processor_error')
      }
      expect(await store.get(job.id)).toMatchObject({ state: 'dead', attempts: 3 })
      expect(await store.retryManually(job.id)).toMatchObject({ state: 'queued', attempts: 0, reasonCode: 'manual_retry' })
      expect(await store.retryManually(job.id)).toBeUndefined()
      await store.claim()
      expect(await store.retryManually(job.id)).toBeUndefined()
      expect(await store.get(job.id)).toMatchObject({ state: 'running', attempts: 1 })
      await store.complete(job.id)
      expect(await store.retryManually(job.id)).toBeUndefined()
      expect(await store.get(job.id)).toMatchObject({ state: 'succeeded', attempts: 1 })
    })
  }, 60_000)

  it('migrates a legacy queue key without losing attempts, state or deduplication', async () => {
    const root = await mkdtemp(join(tmpdir(), 'knowex-memory-job-migration-'))
    roots.push(root)
    const options = { dataDir: join(root, 'pglite'), brainId }
    const store = new MemoryJobStore(options)
    const original = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
    await store.claim()
    await store.block(original.id, 'provider_unavailable')
    await store.close()
    const legacy = await openPglite(options.dataDir)
    try {
      await legacy.query('UPDATE memory_jobs SET idempotency_key = $1 WHERE id = $2', [`extract-v1:annotation:doc-1:note-1:${'a'.repeat(64)}`, original.id])
      await legacy.query("UPDATE memory_metadata SET value = '1' WHERE key = 'schema_version'")
    } finally { await legacy.close() }
    try {
      const migrated = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      expect(migrated).toMatchObject({ id: original.id, state: 'blocked', attempts: 1, reasonCode: 'provider_unavailable' })
      expect(await store.list()).toHaveLength(1)
    } finally { await store.close() }
  }, 60_000)

  it('does not consume retry attempts for deferred regions and other workspaces', async () => {
    await withStore(async store => {
      const first = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      await store.enqueue({ signal: { ...signal(), contentHash: 'b'.repeat(64) }, sourceId, promptVersion: 'extract-v1' })
      const other = await store.enqueue({ signal: signal(), sourceId: 'ws_other', promptVersion: 'extract-v1' })
      expect(await store.claim(2, ['note-1'], sourceId)).toEqual([])
      expect(await store.claim(2, [], sourceId)).toHaveLength(1)
      await store.release(first.id, 'extraction_paused')
      expect(await store.get(first.id)).toMatchObject({ state: 'queued', attempts: 0 })
      expect(await store.get(other.id)).toMatchObject({ state: 'queued', attempts: 0 })
    })
  }, 60_000)

  it('claims each queued job at most once when consumers wake concurrently', async () => {
    await withStore(async store => {
      await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      await store.enqueue({ signal: { ...signal(), regionId: 'note-2' }, sourceId, promptVersion: 'extract-v1' })
      const claimed = (await Promise.all([store.claim(2), store.claim(2)])).flat()
      expect(claimed).toHaveLength(2)
      expect(new Set(claimed.map(job => job.id)).size).toBe(2)
      expect((await store.list()).map(job => job.attempts)).toEqual([1, 1])
    })
  }, 60_000)

  it('keeps identical document locators from different workspaces separate', async () => {
    await withStore(async store => {
      const first = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      const second = await store.enqueue({ signal: signal(), sourceId: 'ws_223e4567-e89b-12d3-a456-426614174000', promptVersion: 'extract-v1' })
      expect(second.id).not.toBe(first.id)
      expect(await store.list()).toHaveLength(2)
    })
  }, 60_000)

  it('persists locator-only jobs and de-duplicates by prompt version idempotency key', async () => {
    await withStore(async (store) => {
      const first = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      const second = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })

      expect(second.id).toBe(first.id)
      expect(await store.list()).toHaveLength(1)
      expect(JSON.stringify(second)).not.toContain('source text')
      expect(second).toMatchObject({ state: 'queued', attempts: 0, documentId: 'doc-1', regionId: 'note-1', contentHash: 'a'.repeat(64) })
    })
  }, 60_000)

  it('claims, completes, retries, blocks, unblocks, and marks dead after bounded attempts', async () => {
    await withStore(async (store) => {
      const job = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })

      expect((await store.claim(1))[0]).toMatchObject({ id: job.id, state: 'running', attempts: 1 })
      await expect(store.complete(job.id)).resolves.toMatchObject({ state: 'succeeded' })

      const retryJob = await store.enqueue({ signal: { ...signal(), regionId: 'note-2', contentHash: 'b'.repeat(64) }, sourceId, promptVersion: 'extract-v1' })
      await store.claim()
      await expect(store.retry(retryJob.id, 'provider_unavailable')).resolves.toMatchObject({ state: 'queued', reasonCode: 'provider_unavailable' })
      await store.claim()
      await store.retry(retryJob.id, 'provider_unavailable')
      await store.claim()
      await expect(store.retry(retryJob.id, 'provider_unavailable')).resolves.toMatchObject({ state: 'dead' })

      const blocked = await store.enqueue({ signal: { ...signal(), regionId: 'note-3', contentHash: 'c'.repeat(64) }, sourceId, promptVersion: 'extract-v1' })
      await expect(store.block(blocked.id, 'missing_provider')).resolves.toMatchObject({ state: 'blocked' })
      await expect(store.unblock(blocked.id)).resolves.toMatchObject({ state: 'queued' })
      expect((await store.counts()).dead).toBe(1)
    })
  }, 60_000)

  it('recovers interrupted running jobs after restart without storing content', async () => {
    await withStore(async (store) => {
      const job = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      await store.claim()

      await expect(store.recoverInterrupted()).resolves.toBe(1)
      await expect(store.get(job.id)).resolves.toMatchObject({ state: 'queued', reasonCode: 'restart_recovery' })
    })
  }, 60_000)

  it('clears terminal derived activity while preserving active jobs', async () => {
    await withStore(async (store) => {
      const succeeded = await store.enqueue({ signal: signal(), sourceId, promptVersion: 'extract-v1' })
      const active = await store.enqueue({ signal: { ...signal(), regionId: 'note-2', contentHash: 'b'.repeat(64) }, sourceId, promptVersion: 'extract-v1' })

      await store.complete(succeeded.id)

      await expect(store.clearDerivedActivity()).resolves.toBe(1)
      await expect(store.get(succeeded.id)).resolves.toBeUndefined()
      await expect(store.get(active.id)).resolves.toMatchObject({ state: 'queued' })
    })
  }, 60_000)
})

async function withStore<T>(fn: (store: MemoryJobStore) => Promise<T>, options: Partial<MemoryJobStoreOptions> = {}): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), 'knowex-memory-jobs-'))
  roots.push(root)
  const store = new MemoryJobStore({
    dataDir: join(root, 'pglite'),
    brainId,
    idFactory: () => `mjob_${++nextId}`,
    now: () => '2026-08-11T00:00:00.000Z',
    ...options
  })
  try {
    return await fn(store)
  } finally {
    await store.close()
  }
}

function signal(): MemorySignal {
  return {
    id: 'sig-1',
    kind: 'annotation',
    documentId: 'doc-1',
    regionId: 'note-1',
    contentHash: 'a'.repeat(64),
    reasonCode: 'eligible',
    createdAt: '2026-08-11T00:00:00.000Z'
  }
}
