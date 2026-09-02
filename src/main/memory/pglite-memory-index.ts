/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import type { PGlite } from '@electric-sql/pglite'
import type { MemoryFact } from '../../shared/domain/memory'
import { memoryFactSchema } from '../../shared/contracts/schemas/memory'
import { openPglite } from './pglite-runtime'
import { installMemoryIndexSchema } from './memory-index-schema'
import type { MemoryFileProjection, MemoryIndexPort, MemoryIndexedSearchResult, MemorySnippetProjection } from './memory-index'
import { buildLexicalTerms } from './memory-lexical'

export interface PgliteMemoryIndexOptions {
  dataDir: string
  brainId: string | (() => Promise<string>)
}

export class PgliteMemoryIndex implements MemoryIndexPort {
  private db?: PGlite

  constructor(private readonly options: PgliteMemoryIndexOptions) {}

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
    await db.query('DELETE FROM memory_facts WHERE brain_id = $1 AND fact_id = $2', [await this.brainId(), factId])
  }

  async replaceFileProjection(input: MemoryFileProjection): Promise<void> {
    const db = await this.requireDb()
    const brainId = await this.brainId()
    const generation = input.generation ?? await this.nextGeneration()
    const now = new Date().toISOString()
    await db.query('BEGIN')
    try {
      await db.query('INSERT INTO memory_sources (brain_id, source_id, updated_at) VALUES ($1, $2, $3) ON CONFLICT (brain_id, source_id) DO UPDATE SET updated_at = excluded.updated_at', [brainId, input.sourceId, now])
      await db.query('DELETE FROM memory_facts WHERE brain_id = $1 AND source_id = $2 AND file_path = $3', [brainId, input.sourceId, input.filePath])
      await db.query('DELETE FROM memory_snippets WHERE brain_id = $1 AND source_id = $2 AND file_path = $3', [brainId, input.sourceId, input.filePath])
      await db.query('DELETE FROM memory_entities WHERE brain_id = $1 AND source_id = $2', [brainId, input.sourceId])
      await db.query('DELETE FROM memory_aliases WHERE brain_id = $1 AND source_id = $2', [brainId, input.sourceId])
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
        await this.insertSnippet(db, input, snippet, generation, now)
      }
      await this.rebuildEntities(db, brainId, input.sourceId, generation)
      await db.query('COMMIT')
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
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
        const score = terms.reduce((sum, term) => sum + (termSet.includes(term) || fact.claim.toLowerCase().includes(term) ? 1 : 0), 0)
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
    for (const table of ['memory_aliases', 'memory_entities', 'memory_snippets', 'memory_facts', 'memory_files', 'memory_sources', 'memory_jobs']) {
      await db.query(`DELETE FROM ${table} WHERE brain_id = $1`, [brainId])
    }
    await db.exec(`
      DELETE FROM memory_diagnostics;
      DELETE FROM memory_rebuilds;
    `)
  }

  private async requireDb(): Promise<PGlite> {
    await this.initialize()
    return this.db!
  }

  private async nextGeneration(): Promise<number> {
    const db = await this.requireDb()
    const result = await db.query<{ generation: number }>('SELECT COALESCE(MAX(generation), 0) + 1 AS generation FROM memory_files WHERE brain_id = $1', [await this.brainId()])
    return Number(result.rows[0]?.generation ?? 1)
  }

  private async insertSnippet(db: PGlite, input: MemoryFileProjection, snippet: MemorySnippetProjection, generation: number, now: string): Promise<void> {
    await db.query(`
      INSERT INTO memory_snippets (brain_id, source_id, snippet_id, fact_id, file_path, text, terms, file_sha256, generation)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `, [this.options.brainId, input.sourceId, snippet.id, snippet.factId, input.filePath, snippet.text, snippet.terms.join(' '), input.fileSha256, generation])
    void now
  }

  private async rebuildEntities(db: PGlite, brainId: string, sourceId: string, generation: number): Promise<void> {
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
