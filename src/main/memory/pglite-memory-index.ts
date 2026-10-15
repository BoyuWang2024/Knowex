/** Derived Memory projections; Markdown stays canonical. File replacement must
 * use PGlite's exclusive transaction API so parallel reconciliation cannot mix
 * BEGIN/COMMIT boundaries or erase another file's entities. */
import type { PGlite, Transaction } from '@electric-sql/pglite'
import type { MemoryFact } from '../../shared/domain/memory'
import { memoryFactSchema } from '../../shared/contracts/schemas/memory'
import { acquireMemoryDatabase, type MemoryDatabaseLease } from './memory-database'
import type { MemoryFileProjection, MemoryIndexPort, MemoryIndexedSearchResult, MemorySnippetProjection } from './memory-index'
import { buildLexicalTerms, scoreMemoryFact } from './memory-lexical'

export interface PgliteMemoryIndexOptions {
  dataDir: string
  brainId: string | (() => Promise<string>)
}

export class PgliteMemoryIndex implements MemoryIndexPort {
  private db?: PGlite
  private lease?: Promise<MemoryDatabaseLease>

  constructor(private readonly options: PgliteMemoryIndexOptions) {}

  async initialize(): Promise<void> {
    this.lease ??= acquireMemoryDatabase(this.options.dataDir).catch(error => { this.lease = undefined; throw error })
    this.db = (await this.lease).db
  }

  async close(): Promise<void> {
    if (!this.lease) return
    try { await (await this.lease).release() } finally { this.lease = undefined; this.db = undefined }
  }

  async upsertFact(fact: MemoryFact): Promise<void> {
    await this.replaceFileProjection({
      sourceId: fact.sourceId,
      filePath: `memory://single/${fact.id}`,
      fileSha256: fact.provenance.evidenceSha256,
      fenceVersion: 1,
      facts: [fact],
      snippets: []
    })
  }

  async deleteFact(factId: string): Promise<void> {
    const db = await this.requireDb()
    const brainId = await this.brainId()
    await db.transaction(async tx => {
      const deleted = await tx.query<{ source_id: string }>('DELETE FROM memory_facts WHERE brain_id = $1 AND fact_id = $2 RETURNING source_id', [brainId, factId])
      await tx.query('DELETE FROM memory_snippets WHERE brain_id = $1 AND fact_id = $2', [brainId, factId])
      const generation = await this.nextGeneration(tx, brainId)
      for (const sourceId of new Set(deleted.rows.map(row => row.source_id))) {
        await tx.query('DELETE FROM memory_entities WHERE brain_id = $1 AND source_id = $2', [brainId, sourceId])
        await tx.query('DELETE FROM memory_aliases WHERE brain_id = $1 AND source_id = $2', [brainId, sourceId])
        await this.rebuildEntities(tx, brainId, sourceId, generation)
      }
    })
  }

  async replaceFileProjection(input: MemoryFileProjection): Promise<void> {
    const db = await this.requireDb()
    const brainId = await this.brainId()
    await db.transaction(tx => this.writeProjection(tx, brainId, input))
  }

  /** Replace one complete scope generation atomically; another workspace and
   * all extraction queues remain intact if any projection fails validation. */
  async replaceScopeProjections(sourceIds: string[], projections: MemoryFileProjection[]): Promise<void> {
    const ids = [...new Set(sourceIds)]
    if (projections.some(projection => !ids.includes(projection.sourceId))) throw new Error('Memory rebuild projection is outside its scope.')
    const brainId = await this.brainId()
    await (await this.requireDb()).transaction(async tx => {
      const generation = await this.nextGeneration(tx, brainId)
      for (const table of ['memory_aliases', 'memory_entities', 'memory_snippets', 'memory_facts', 'memory_files', 'memory_sources']) {
        await tx.query(`DELETE FROM ${table} WHERE brain_id = $1 AND source_id = ANY($2::text[])`, [brainId, ids])
      }
      for (const projection of projections) await this.writeProjection(tx, brainId, { ...projection, generation }, false)
      for (const sourceId of ids) await this.rebuildEntities(tx, brainId, sourceId, generation)
    })
  }

  private async writeProjection(db: Transaction, brainId: string, input: MemoryFileProjection, refreshEntities = true): Promise<void> {
    if (input.facts.some(fact => fact.sourceId !== input.sourceId)) throw new Error('Memory fact identity does not match its registered source.')
    const now = new Date().toISOString()
    const generation = input.generation ?? await this.nextGeneration(db, brainId)
    await db.query('INSERT INTO memory_sources (brain_id, source_id, updated_at) VALUES ($1, $2, $3) ON CONFLICT (brain_id, source_id) DO UPDATE SET updated_at = excluded.updated_at', [brainId, input.sourceId, now])
    await db.query('DELETE FROM memory_facts WHERE brain_id = $1 AND source_id = $2 AND file_path = $3', [brainId, input.sourceId, input.filePath])
    await db.query('DELETE FROM memory_snippets WHERE brain_id = $1 AND source_id = $2 AND file_path = $3', [brainId, input.sourceId, input.filePath])
    await db.query(`
      INSERT INTO memory_files (brain_id, source_id, file_path, file_sha256, fence_version, generation, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (brain_id, source_id, file_path) DO UPDATE SET file_sha256 = excluded.file_sha256, fence_version = excluded.fence_version, generation = excluded.generation, updated_at = excluded.updated_at
    `, [brainId, input.sourceId, input.filePath, input.fileSha256, input.fenceVersion, generation, now])
    for (const fact of input.facts) {
      await db.query(`
        INSERT INTO memory_facts (brain_id, source_id, fact_id, file_path, fact_json, claim, layer, kind, state, notability, visibility, terms, entity_slugs, file_sha256, fence_version, generation, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
      `, [
        brainId,
        input.sourceId,
        fact.id,
        input.filePath,
        JSON.stringify(fact),
        fact.claim,
        fact.layer,
        fact.kind,
        fact.state,
        fact.notability,
        fact.visibility,
        buildLexicalTerms([fact.claim, fact.entitySlugs.join(' '), fact.kind, fact.notability].join(' ')).join(' '),
        fact.entitySlugs.join(','),
        input.fileSha256,
        input.fenceVersion,
        generation,
        fact.createdAt,
        now
      ])
    }
    for (const snippet of input.snippets) {
      await this.insertSnippet(db, brainId, input, snippet, generation)
    }
    if (refreshEntities) {
      await db.query('DELETE FROM memory_entities WHERE brain_id = $1 AND source_id = $2', [brainId, input.sourceId])
      await db.query('DELETE FROM memory_aliases WHERE brain_id = $1 AND source_id = $2', [brainId, input.sourceId])
      await this.rebuildEntities(db, brainId, input.sourceId, generation)
    }
  }

  async getFact(factId: string): Promise<MemoryFact | undefined> {
    const db = await this.requireDb()
    const result = await db.query<{ fact_json: string }>('SELECT fact_json FROM memory_facts WHERE brain_id = $1 AND fact_id = $2 LIMIT 1', [await this.brainId(), factId])
    const row = result.rows[0]
    return row ? memoryFactSchema.parse(JSON.parse(row.fact_json)) : undefined
  }

  async listFacts(): Promise<MemoryFact[]> {
    const db = await this.requireDb()
    const result = await db.query<{ fact_json: string }>('SELECT fact_json FROM memory_facts WHERE brain_id = $1 ORDER BY created_at, fact_id', [await this.brainId()])
    return result.rows.map((row) => memoryFactSchema.parse(JSON.parse(row.fact_json)))
  }

  async searchFacts(terms: string[], options: { sourceIds?: string[]; limit?: number } = {}): Promise<MemoryIndexedSearchResult[]> {
    const db = await this.requireDb()
    const rows = await db.query<{ fact_json: string; file_path: string; file_sha256: string; terms: string }>('SELECT fact_json, file_path, file_sha256, terms FROM memory_facts WHERE brain_id = $1', [await this.brainId()])
    const wantedSources = new Set(options.sourceIds ?? [])
    return rows.rows
      .map((row) => {
        const fact = memoryFactSchema.parse(JSON.parse(row.fact_json))
        const termSet = row.terms.split(/\s+/).filter(Boolean)
        const score = scoreMemoryFact(fact, terms)
        return { fact, filePath: row.file_path, fileSha256: row.file_sha256, terms: termSet, score }
      })
      .filter((item) => item.fact.state === 'active')
      .filter((item) => !wantedSources.size || wantedSources.has(item.fact.sourceId))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.fact.createdAt.localeCompare(b.fact.createdAt) || a.fact.id.localeCompare(b.fact.id))
      .slice(0, options.limit ?? 100)
  }

  async isFresh(input: { factId: string; fileSha256: string }): Promise<boolean> {
    const db = await this.requireDb()
    const result = await db.query<{ file_sha256: string }>('SELECT file_sha256 FROM memory_facts WHERE brain_id = $1 AND fact_id = $2 LIMIT 1', [await this.brainId(), input.factId])
    return result.rows[0]?.file_sha256 === input.fileSha256
  }

  async deleteDerivedIndex(): Promise<void> {
    const db = await this.requireDb()
    const brainId = await this.brainId()
    await db.transaction(async tx => {
      for (const table of ['memory_aliases', 'memory_entities', 'memory_snippets', 'memory_facts', 'memory_files', 'memory_sources']) {
        await tx.query(`DELETE FROM ${table} WHERE brain_id = $1`, [brainId])
      }
      await tx.exec('DELETE FROM memory_diagnostics; DELETE FROM memory_rebuilds;')
    })
  }

  private async requireDb(): Promise<PGlite> {
    await this.initialize()
    return this.db!
  }

  private async nextGeneration(db: Transaction, brainId: string): Promise<number> {
    const result = await db.query<{ generation: number }>('SELECT COALESCE(MAX(generation), 0) + 1 AS generation FROM memory_files WHERE brain_id = $1', [brainId])
    return Number(result.rows[0]?.generation ?? 1)
  }

  private async insertSnippet(db: Transaction, brainId: string, input: MemoryFileProjection, snippet: MemorySnippetProjection, generation: number): Promise<void> {
    await db.query(`
      INSERT INTO memory_snippets (brain_id, source_id, snippet_id, fact_id, file_path, text, terms, file_sha256, generation)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `, [brainId, input.sourceId, snippet.id, snippet.factId, input.filePath, snippet.text, snippet.terms.join(' '), input.fileSha256, generation])
  }

  private async rebuildEntities(db: Transaction, brainId: string, sourceId: string, generation: number): Promise<void> {
    const facts = await db.query<{ fact_id: string; entity_slugs: string }>('SELECT fact_id, entity_slugs FROM memory_facts WHERE brain_id = $1 AND source_id = $2', [brainId, sourceId])
    const byEntity = new Map<string, string[]>()
    for (const row of facts.rows) {
      for (const slug of row.entity_slugs.split(',').map((value) => value.trim()).filter(Boolean)) {
        byEntity.set(slug, [...(byEntity.get(slug) ?? []), row.fact_id])
      }
    }
    for (const [slug, factIds] of byEntity) {
      await db.query('INSERT INTO memory_entities (brain_id, source_id, entity_slug, display_name, fact_ids, generation) VALUES ($1, $2, $3, $4, $5, $6)', [brainId, sourceId, slug, slug, factIds.join(','), generation])
      await db.query('INSERT INTO memory_aliases (brain_id, source_id, alias, entity_slug, generation) VALUES ($1, $2, $3, $4, $5)', [brainId, sourceId, slug.toLowerCase(), slug, generation])
    }
  }

  private async brainId(): Promise<string> {
    return typeof this.options.brainId === 'string' ? this.options.brainId : await this.options.brainId()
  }
}
