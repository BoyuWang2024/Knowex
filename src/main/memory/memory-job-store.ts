/** Derived PGLite queue for Memory extraction jobs; jobs store only locators and hashes, never source text or provider output. */
import type { PGlite } from '@electric-sql/pglite'
import type { MemoryExtractionSignalKind, MemoryJobRecord, MemoryJobState, MemorySignal } from '../../shared/domain/memory'
import { openPglite } from './pglite-runtime'
import { installMemoryIndexSchema } from './memory-index-schema'

export interface MemoryJobStoreOptions {
  dataDir: string
  brainId: string | (() => Promise<string>)
  now?: () => string
  idFactory?: () => string
}

export interface EnqueueMemoryJobInput {
  signal: MemorySignal
  sourceId: string
  promptVersion: string
}

export class MemoryJobStore {
  private db?: PGlite
  private readonly now: () => string
  private readonly idFactory: () => string

  constructor(private readonly options: MemoryJobStoreOptions) {
    this.now = options.now ?? (() => new Date().toISOString())
    this.idFactory = options.idFactory ?? (() => `mjob_${crypto.randomUUID()}`)
  }

  async initialize(): Promise<void> {
    if (this.db) return
    this.db = await openPglite(this.options.dataDir)
    await installMemoryIndexSchema(this.db)
  }

  async close(): Promise<void> {
    if (!this.db) return
    await this.db.close()
    this.db = undefined
  }

  async enqueue(input: EnqueueMemoryJobInput): Promise<MemoryJobRecord> {
    const brainId = await this.brainId()
    const db = await this.requireDb()
    const now = this.now()
    const idempotencyKey = `${input.promptVersion}:${input.signal.kind}:${input.signal.documentId}:${input.signal.regionId}:${input.signal.contentHash}`
    const id = this.idFactory()
    await db.query(`
      INSERT INTO memory_jobs (brain_id, id, kind, source_id, document_id, region_id, content_hash, prompt_version, idempotency_key, state, reason_code, attempts, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'queued',$10,0,$11)
      ON CONFLICT (brain_id, idempotency_key) DO UPDATE SET updated_at = excluded.updated_at
    `, [brainId, id, input.signal.kind, input.sourceId, input.signal.documentId, input.signal.regionId, input.signal.contentHash, input.promptVersion, idempotencyKey, input.signal.reasonCode, now])
    return (await this.findByIdempotencyKey(idempotencyKey))!
  }

  async claim(limit = 1): Promise<MemoryJobRecord[]> {
    const brainId = await this.brainId()
    const db = await this.requireDb()
    const rows = await db.query<{ id: string }>('SELECT id FROM memory_jobs WHERE brain_id = $1 AND state = $2 ORDER BY updated_at, id LIMIT $3', [brainId, 'queued', limit])
    const claimed: MemoryJobRecord[] = []
    for (const row of rows.rows) {
      await db.query('UPDATE memory_jobs SET state = $1, attempts = attempts + 1, locked_at = $2, updated_at = $2 WHERE brain_id = $3 AND id = $4', ['running', this.now(), brainId, row.id])
      const job = await this.get(row.id)
      if (job) claimed.push(job)
    }
    return claimed
  }

  async complete(id: string): Promise<MemoryJobRecord | undefined> {
    return await this.transition(id, 'succeeded')
  }

  async retry(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined> {
    const job = await this.get(id)
    if (!job) return undefined
    return await this.transition(id, job.attempts >= 3 ? 'dead' : 'queued', reasonCode)
  }

  async block(id: string, reasonCode: string): Promise<MemoryJobRecord | undefined> {
    return await this.transition(id, 'blocked', reasonCode)
  }

  async unblock(id: string): Promise<MemoryJobRecord | undefined> {
    return await this.transition(id, 'queued')
  }

  async recoverInterrupted(): Promise<number> {
    const brainId = await this.brainId()
    const db = await this.requireDb()
    const result = await db.query<{ id: string }>('SELECT id FROM memory_jobs WHERE brain_id = $1 AND state = $2', [brainId, 'running'])
    await db.query('UPDATE memory_jobs SET state = $1, reason_code = $2, locked_at = NULL, updated_at = $3 WHERE brain_id = $4 AND state = $5', ['queued', 'restart_recovery', this.now(), brainId, 'running'])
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
    await (await this.requireDb()).query('UPDATE memory_jobs SET state = $1, reason_code = $2, locked_at = NULL, updated_at = $3 WHERE brain_id = $4 AND id = $5', [state, reasonCode, this.now(), brainId, id])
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
