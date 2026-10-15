/** Derived PGLite queue for Memory extraction jobs; jobs store only locators and hashes, never source text or provider output. */
import type { PGlite } from '@electric-sql/pglite'
import type { MemoryExtractionSignalKind, MemoryJobRecord, MemoryJobState, MemorySignal } from '../../shared/domain/memory'
import { acquireMemoryDatabase, type MemoryDatabaseLease } from './memory-database'
import { MemoryBackfillQueue } from './memory-backfill-queue'
import type { MemoryChangePublisher } from './memory-change-events'

export interface MemoryJobStoreOptions {
  dataDir: string
  brainId: string | (() => Promise<string>)
  now?: () => string
  idFactory?: () => string
  changes?: MemoryChangePublisher
}

export interface EnqueueMemoryJobInput {
  signal: MemorySignal
  sourceId: string
  promptVersion: string
}

export class MemoryJobStore {
  readonly backfill: MemoryBackfillQueue
  private db?: PGlite
  private lease?: Promise<MemoryDatabaseLease>
  private readonly now: () => string
  private readonly idFactory: () => string

  constructor(private readonly options: MemoryJobStoreOptions) {
    this.now = options.now ?? (() => new Date().toISOString())
    this.idFactory = options.idFactory ?? (() => `mjob_${crypto.randomUUID()}`)
    this.backfill = new MemoryBackfillQueue(() => this.requireDb(), () => this.brainId(), this.now, this.idFactory, options.changes)
  }

  async initialize(): Promise<void> {
    this.lease ??= acquireMemoryDatabase(this.options.dataDir).catch(error => { this.lease = undefined; throw error })
    this.db = (await this.lease).db
  }

  async close(): Promise<void> {
    if (!this.lease) return
    try { await (await this.lease).release() } finally { this.lease = undefined; this.db = undefined }
  }

  async enqueue(input: EnqueueMemoryJobInput): Promise<MemoryJobRecord> {
    const brainId = await this.brainId()
    const db = await this.requireDb()
    const now = this.now()
    const idempotencyKey = `${input.sourceId}:${input.promptVersion}:${input.signal.kind}:${input.signal.documentId}:${input.signal.regionId}:${input.signal.contentHash}`
    const id = this.idFactory()
    await db.query(`
      INSERT INTO memory_jobs (brain_id, id, kind, source_id, document_id, region_id, content_hash, prompt_version, idempotency_key, state, reason_code, attempts, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'queued',$10,0,$11)
      ON CONFLICT (brain_id, idempotency_key) DO UPDATE SET updated_at = excluded.updated_at
    `, [brainId, id, input.signal.kind, input.sourceId, input.signal.documentId, input.signal.regionId, input.signal.contentHash, input.promptVersion, idempotencyKey, input.signal.reasonCode, now])
    this.options.changes?.publish('activity')
    return (await this.findByIdempotencyKey(idempotencyKey))!
  }

  async claim(limit = 1, excludedRegionIds: string[] = [], sourceId?: string): Promise<MemoryJobRecord[]> {
    const brainId = await this.brainId()
    const db = await this.requireDb()
    // Exclusive selection and transition prevent two wakes from claiming the
    // same job. Select one per source region before spending an attempt.
    const claimed = await db.transaction(async tx => {
      const candidates = await tx.query<JobRow>(`SELECT * FROM (
        SELECT *, row_number() OVER (PARTITION BY source_id, region_id ORDER BY updated_at, id) AS region_order
        FROM memory_jobs WHERE brain_id = $1 AND state = 'queued'
          AND (batch_id IS NULL OR EXISTS (SELECT 1 FROM memory_backfills b WHERE b.brain_id = memory_jobs.brain_id AND b.id = memory_jobs.batch_id AND b.state = 'running'))
          AND NOT (region_id = ANY($2::text[])) AND ($3::text IS NULL OR source_id = $3)
      ) ranked WHERE region_order = 1 ORDER BY updated_at, id LIMIT $4`, [brainId, excludedRegionIds, sourceId ?? null, Math.max(0, limit)])
      const claimed: MemoryJobRecord[] = []
      for (const row of candidates.rows) {
        const result = await tx.query<JobRow>("UPDATE memory_jobs SET state = 'running', attempts = attempts + 1, locked_at = $1, updated_at = $1 WHERE brain_id = $2 AND id = $3 AND state = 'queued' RETURNING *", [this.now(), brainId, row.id])
        if (result.rows[0]) claimed.push(rowToJob(result.rows[0]))
      }
      return claimed
    })
    if (claimed.length) this.options.changes?.publish('activity')
    return claimed
  }

  /** A pause/capacity decision did not attempt extraction; return the lease
   * without consuming the bounded provider-failure retry budget. */
  async release(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined> {
    const db = await this.requireDb()
    await db.query("UPDATE memory_jobs SET state = 'queued', reason_code = $1, attempts = GREATEST(0, attempts - 1), locked_at = NULL, updated_at = $2 WHERE brain_id = $3 AND id = $4 AND state = 'running'", [reasonCode, this.now(), await this.brainId(), id])
    this.options.changes?.publish('activity')
    return this.get(id)
  }

  async complete(id: string): Promise<MemoryJobRecord | undefined> {
    return await this.transition(id, 'succeeded')
  }

  async retry(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined> {
    await (await this.requireDb()).query("UPDATE memory_jobs SET state = CASE WHEN attempts >= 3 THEN 'dead' ELSE 'queued' END, reason_code = $1, locked_at = NULL, updated_at = $2 WHERE brain_id = $3 AND id = $4 AND state = 'running'", [reasonCode, this.now(), await this.brainId(), id])
    this.options.changes?.publish('activity')
    return this.get(id)
  }

  /** Explicit retries start a new bounded attempt budget. The conditional write
   * prevents double clicks from stealing a running lease or repeating success. */
  async retryManually(id: string): Promise<MemoryJobRecord | undefined> {
    const result = await (await this.requireDb()).query<JobRow>(`UPDATE memory_jobs
      SET state = 'queued', reason_code = 'manual_retry', attempts = 0, locked_at = NULL, batch_id = NULL, updated_at = $1
      WHERE brain_id = $2 AND id = $3 AND state IN ('failed', 'blocked', 'dead', 'cancelled') RETURNING *`,
    [this.now(), await this.brainId(), id])
    if (result.rows.length) this.options.changes?.publish('activity')
    return result.rows[0] ? rowToJob(result.rows[0]) : undefined
  }

  async block(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined> {
    return await this.transition(id, 'blocked', reasonCode)
  }

  async unblock(id: string): Promise<MemoryJobRecord | undefined> {
    return await this.transition(id, 'queued')
  }

  /** Explicit lifecycle recovery only: an ordinary wake must not continuously
   * retry unavailable providers. Preserve actual failures and batch ownership. */
  async resumeBlocked(sourceId: string, enabledKinds: readonly MemoryExtractionSignalKind[]): Promise<number> {
    if (!enabledKinds.length) return 0
    const result = await (await this.requireDb()).query<{ id: string }>(`UPDATE memory_jobs
      SET state = 'queued', reason_code = 'extraction_resumed', attempts = GREATEST(0, attempts - 1), locked_at = NULL, updated_at = $1
      WHERE brain_id = $2 AND source_id = $3 AND kind = ANY($4::text[]) AND state = 'blocked'
        AND reason_code IN ('extraction_paused','provider_unavailable')
        AND (batch_id IS NULL OR EXISTS (SELECT 1 FROM memory_backfills b WHERE b.brain_id = memory_jobs.brain_id AND b.id = memory_jobs.batch_id AND b.state = 'running'))
      RETURNING id`, [this.now(), await this.brainId(), sourceId, [...enabledKinds]])
    if (result.rows.length) this.options.changes?.publish('activity')
    return result.rows.length
  }

  async recoverInterrupted(): Promise<number> {
    const brainId = await this.brainId()
    const db = await this.requireDb()
    const result = await db.query<{ id: string }>('SELECT id FROM memory_jobs WHERE brain_id = $1 AND state = $2', [brainId, 'running'])
    await db.query('UPDATE memory_jobs SET state = $1, reason_code = $2, locked_at = NULL, updated_at = $3 WHERE brain_id = $4 AND state = $5', ['queued', 'restart_recovery', this.now(), brainId, 'running'])
    if (result.rows.length) this.options.changes?.publish('activity')
    return result.rows.length
  }

  async counts(): Promise<Record<MemoryJobState, number>> {
    const jobs = await this.list()
    const counts = Object.fromEntries(['queued', 'running', 'succeeded', 'failed', 'paused', 'cancelled', 'blocked', 'dead'].map((state) => [state, 0])) as Record<MemoryJobState, number>
    for (const job of jobs) counts[job.state] += 1
    return counts
  }

  async clearDerivedActivity(): Promise<number> {
    const brainId = await this.brainId()
    const terminal = ['succeeded', 'failed', 'cancelled', 'dead']
    const before = await this.list()
    await (await this.requireDb()).query("DELETE FROM memory_jobs WHERE brain_id = $1 AND state IN ('succeeded', 'failed', 'cancelled', 'dead')", [brainId])
    if (before.some(job => terminal.includes(job.state))) this.options.changes?.publish('activity')
    return before.filter((job) => terminal.includes(job.state)).length
  }

  async get(id: string): Promise<MemoryJobRecord | undefined> {
    const brainId = await this.brainId()
    const result = await (await this.requireDb()).query<JobRow>('SELECT * FROM memory_jobs WHERE brain_id = $1 AND id = $2 LIMIT 1', [brainId, id])
    return result.rows[0] ? rowToJob(result.rows[0]) : undefined
  }

  async list(): Promise<MemoryJobRecord[]> {
    const brainId = await this.brainId()
    const result = await (await this.requireDb()).query<JobRow>('SELECT * FROM memory_jobs WHERE brain_id = $1 ORDER BY updated_at, id', [brainId])
    return result.rows.map(rowToJob)
  }

  private async transition(id: string, state: MemoryJobState, reasonCode?: string): Promise<MemoryJobRecord | undefined> {
    const brainId = await this.brainId()
    await (await this.requireDb()).query("UPDATE memory_jobs SET state = $1, reason_code = $2, locked_at = NULL, updated_at = $3 WHERE brain_id = $4 AND id = $5 AND state IN ('queued','running','blocked')", [state, reasonCode, this.now(), brainId, id])
    this.options.changes?.publish('activity')
    return await this.get(id)
  }

  private async findByIdempotencyKey(idempotencyKey: string): Promise<MemoryJobRecord | undefined> {
    const brainId = await this.brainId()
    const result = await (await this.requireDb()).query<JobRow>('SELECT * FROM memory_jobs WHERE brain_id = $1 AND idempotency_key = $2 LIMIT 1', [brainId, idempotencyKey])
    return result.rows[0] ? rowToJob(result.rows[0]) : undefined
  }

  private async requireDb(): Promise<PGlite> {
    await this.initialize()
    return this.db!
  }

  private async brainId(): Promise<string> {
    return typeof this.options.brainId === 'string' ? this.options.brainId : await this.options.brainId()
  }
}

interface JobRow {
  batch_id: string | null
  id: string
  kind: string
  source_id: string
  document_id: string
  region_id: string
  content_hash: string
  prompt_version: string
  idempotency_key: string
  state: string
  reason_code: string | null
  attempts: number
  locked_at: string | null
  updated_at: string
}

function rowToJob(row: JobRow): MemoryJobRecord {
  return {
    batchId: row.batch_id ?? undefined,
    id: row.id,
    kind: row.kind as MemoryExtractionSignalKind,
    sourceId: row.source_id,
    documentId: row.document_id,
    regionId: row.region_id,
    contentHash: row.content_hash,
    promptVersion: row.prompt_version,
    idempotencyKey: row.idempotency_key,
    state: row.state as MemoryJobState,
    reasonCode: row.reason_code ?? undefined,
    attempts: Number(row.attempts),
    lockedAt: row.locked_at ?? undefined,
    updatedAt: row.updated_at
  }
}
