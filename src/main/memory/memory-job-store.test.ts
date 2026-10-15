/** Real queue persistence tests cover atomic claims, workspace isolation and
 * bounded retries; database behavior is never replaced by a mock. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { MemorySignal } from '../../shared/domain/memory'
import { MemoryJobStore } from './memory-job-store'
import { openPglite } from './pglite-runtime'

const roots: string[] = []
const brainId = 'brain_123e4567-e89b-12d3-a456-426614174000'
const sourceId = 'ws_123e4567-e89b-12d3-a456-426614174000'
let nextId = 0

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('MemoryJobStore', () => {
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

async function withStore<T>(fn: (store: MemoryJobStore) => Promise<T>): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), 'knowex-memory-jobs-'))
  roots.push(root)
  const store = new MemoryJobStore({
    dataDir: join(root, 'pglite'),
    brainId,
    idFactory: () => `mjob_${++nextId}`,
    now: () => '2026-08-11T00:00:00.000Z'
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
