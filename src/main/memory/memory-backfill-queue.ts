/** Backfill ownership is derived queue metadata, never source text. Atomic
 * insertion avoids adopting ordinary or previously completed extraction jobs. */
import type { PGlite } from '@electric-sql/pglite'
import type { MemoryBackfillRun, MemoryJobState } from '../../shared/domain/memory'
import type { EnqueueMemoryJobInput } from './memory-job-store'
import type { MemoryChangePublisher } from './memory-change-events'

type Queryable = Pick<PGlite, 'query'>
interface BatchRow { id: string; state: MemoryBackfillRun['state']; queued: number; skipped: number }

export class MemoryBackfillQueue {
  constructor(private readonly database: () => Promise<PGlite>, private readonly brain: () => Promise<string>, private readonly now: () => string, private readonly jobId: () => string, private readonly changes?: MemoryChangePublisher) {}

  async create(input: { id: string; sourceId: string; skipped: number; jobs: EnqueueMemoryJobInput[] }): Promise<MemoryBackfillRun> {
    const brainId = await this.brain()
    const batch = await (await this.database()).transaction(async tx => {
      const active = await tx.query(`SELECT id FROM memory_backfills b WHERE brain_id = $1 AND source_id = $2
        AND state IN ('running','paused') AND EXISTS (SELECT 1 FROM memory_jobs j WHERE j.brain_id = b.brain_id AND j.batch_id = b.id AND j.state IN ('queued','running','paused','blocked'))`, [brainId, input.sourceId])
      if (active.rows.length) throw new Error('已有未结束的回填，请先继续或取消。 / Resume or cancel the existing backfill first.')
      let queued = 0
      for (const job of input.jobs) {
        if (job.sourceId !== input.sourceId) throw new Error('Backfill source mismatch.')
        const signal = job.signal
        const key = `${job.sourceId}:${job.promptVersion}:${signal.kind}:${signal.documentId}:${signal.regionId}:${signal.contentHash}`
        const result = await tx.query(`INSERT INTO memory_jobs (brain_id,id,kind,source_id,document_id,region_id,content_hash,prompt_version,idempotency_key,state,reason_code,attempts,updated_at,batch_id)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'queued',$10,0,$11,$12) ON CONFLICT (brain_id,idempotency_key) DO NOTHING RETURNING id`,
        [brainId, this.jobId(), signal.kind, input.sourceId, signal.documentId, signal.regionId, signal.contentHash, job.promptVersion, key, signal.reasonCode, this.now(), input.id])
        queued += result.rows.length
      }
      await tx.query('INSERT INTO memory_backfills (brain_id,id,source_id,state,queued,skipped,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [brainId, input.id, input.sourceId, 'running', queued, input.skipped + input.jobs.length - queued, this.now()])
      return this.read(tx, brainId, input.sourceId, input.id)
    })
    this.changes?.publish('activity')
    return batch
  }

  async status(sourceId: string): Promise<MemoryBackfillRun> {
    return this.read(await this.database(), await this.brain(), sourceId)
  }

  async control(id: string, sourceId: string, state: 'paused' | 'running' | 'cancelled'): Promise<MemoryBackfillRun> {
    const brainId = await this.brain()
    const updated = await (await this.database()).transaction(async tx => {
      const batch = await this.read(tx, brainId, sourceId, id)
      if (batch.id !== id || !['running', 'paused'].includes(batch.state)) throw new Error('回填已结束或工作区已改变，请刷新。 / Backfill finished or workspace changed; refresh first.')
      if (state === 'running' && batch.state !== 'paused') throw new Error('Backfill is not paused.')
      await tx.query('UPDATE memory_backfills SET state = $1 WHERE brain_id = $2 AND source_id = $3 AND id = $4', [state, brainId, sourceId, id])
      if (state === 'running') {
        await tx.query("UPDATE memory_jobs SET state = 'queued', reason_code = 'backfill_resumed', updated_at = $1 WHERE brain_id = $2 AND source_id = $3 AND batch_id = $4 AND state = 'paused'", [this.now(), brainId, sourceId, id])
      } else {
        await tx.query(`UPDATE memory_jobs SET state = $1, reason_code = $2, locked_at = NULL,
          attempts = CASE WHEN state = 'running' OR (state = 'blocked' AND reason_code IN ('extraction_paused','provider_unavailable')) THEN GREATEST(0, attempts - 1) ELSE attempts END, updated_at = $3
          WHERE brain_id = $4 AND source_id = $5 AND batch_id = $6 AND state IN ('queued','running','paused','blocked')`, [state, `backfill_${state}`, this.now(), brainId, sourceId, id])
      }
      return this.read(tx, brainId, sourceId, id)
    })
    this.changes?.publish('activity')
    return updated
  }

  private async read(db: Queryable, brainId: string, sourceId: string, id?: string): Promise<MemoryBackfillRun> {
    const result = await db.query<BatchRow>('SELECT id,state,queued,skipped FROM memory_backfills WHERE brain_id = $1 AND source_id = $2 AND ($3::text IS NULL OR id = $3) ORDER BY created_at DESC,id DESC LIMIT 1', [brainId, sourceId, id ?? null])
    const batch = result.rows[0]
    if (!batch) return { id: 'backfill_idle', state: 'idle', queued: 0, skipped: 0, counts: {} }
    const jobs = await db.query<{ state: MemoryJobState; count: string }>('SELECT state,count(*) AS count FROM memory_jobs WHERE brain_id = $1 AND source_id = $2 AND batch_id = $3 GROUP BY state', [brainId, sourceId, batch.id])
    const counts = Object.fromEntries(jobs.rows.map(row => [row.state, Number(row.count)])) as Partial<Record<MemoryJobState, number>>
    // A deferred provider/source still owns unfinished work and its controls.
    const pending = (counts.queued ?? 0) + (counts.running ?? 0) + (counts.paused ?? 0) + (counts.blocked ?? 0)
    return { ...batch, state: batch.state === 'cancelled' ? 'cancelled' : pending ? batch.state : 'completed', counts }
  }
}
