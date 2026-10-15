/** Additive queue migrations preserve existing jobs. Version 3 records backfill
 * ownership so a batch can be controlled and reopened independently. */
import type { PGlite } from '@electric-sql/pglite'

export const MEMORY_INDEX_SCHEMA_VERSION = 3

export async function installMemoryIndexSchema(db: PGlite): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS memory_metadata (
      key text PRIMARY KEY,
      value text NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memory_sources (
      brain_id text NOT NULL,
      source_id text NOT NULL,
      updated_at text NOT NULL,
      PRIMARY KEY (brain_id, source_id)
    );
    CREATE TABLE IF NOT EXISTS memory_files (
      brain_id text NOT NULL,
      source_id text NOT NULL,
      file_path text NOT NULL,
      file_sha256 text NOT NULL,
      fence_version integer NOT NULL,
      generation integer NOT NULL,
      updated_at text NOT NULL,
      PRIMARY KEY (brain_id, source_id, file_path)
    );
    CREATE TABLE IF NOT EXISTS memory_facts (
      brain_id text NOT NULL,
      source_id text NOT NULL,
      fact_id text NOT NULL,
      file_path text NOT NULL,
      fact_json text NOT NULL,
      claim text NOT NULL,
      layer text NOT NULL,
      kind text NOT NULL,
      state text NOT NULL,
      notability text NOT NULL,
      visibility text NOT NULL,
      terms text NOT NULL,
      entity_slugs text NOT NULL,
      file_sha256 text NOT NULL,
      fence_version integer NOT NULL,
      generation integer NOT NULL,
      created_at text NOT NULL,
      updated_at text NOT NULL,
      PRIMARY KEY (brain_id, source_id, fact_id)
    );
    CREATE TABLE IF NOT EXISTS memory_entities (
      brain_id text NOT NULL,
      source_id text NOT NULL,
      entity_slug text NOT NULL,
      display_name text NOT NULL,
      fact_ids text NOT NULL,
      generation integer NOT NULL,
      PRIMARY KEY (brain_id, source_id, entity_slug)
    );
    CREATE TABLE IF NOT EXISTS memory_aliases (
      brain_id text NOT NULL,
      source_id text NOT NULL,
      alias text NOT NULL,
      entity_slug text NOT NULL,
      generation integer NOT NULL,
      PRIMARY KEY (brain_id, source_id, alias, entity_slug)
    );
    CREATE TABLE IF NOT EXISTS memory_snippets (
      brain_id text NOT NULL,
      source_id text NOT NULL,
      snippet_id text NOT NULL,
      fact_id text,
      file_path text NOT NULL,
      text text NOT NULL,
      terms text NOT NULL,
      file_sha256 text NOT NULL,
      generation integer NOT NULL,
      PRIMARY KEY (brain_id, source_id, snippet_id)
    );
    CREATE TABLE IF NOT EXISTS memory_diagnostics (
      id text PRIMARY KEY,
      source_id text NOT NULL,
      file_path text,
      code text NOT NULL,
      message text NOT NULL,
      created_at text NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memory_jobs (
      brain_id text NOT NULL,
      id text NOT NULL,
      kind text NOT NULL,
      source_id text NOT NULL,
      document_id text NOT NULL,
      region_id text NOT NULL,
      content_hash text NOT NULL,
      prompt_version text NOT NULL,
      idempotency_key text NOT NULL,
      state text NOT NULL,
      reason_code text,
      attempts integer NOT NULL,
      locked_at text,
      updated_at text NOT NULL,
      PRIMARY KEY (brain_id, id),
      UNIQUE (brain_id, idempotency_key)
    );
    CREATE TABLE IF NOT EXISTS memory_rebuilds (
      generation integer PRIMARY KEY,
      reason text NOT NULL,
      state text NOT NULL,
      started_at text NOT NULL,
      completed_at text
    );
    ALTER TABLE memory_jobs ADD COLUMN IF NOT EXISTS batch_id text;
    CREATE TABLE IF NOT EXISTS memory_backfills (
      brain_id text NOT NULL,
      id text NOT NULL,
      source_id text NOT NULL,
      state text NOT NULL,
      queued integer NOT NULL,
      skipped integer NOT NULL,
      created_at text NOT NULL,
      PRIMARY KEY (brain_id, id)
    );
    CREATE INDEX IF NOT EXISTS memory_facts_terms_idx ON memory_facts USING gin (terms gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS memory_snippets_terms_idx ON memory_snippets USING gin (terms gin_trgm_ops);
  `)
  await db.query("UPDATE memory_jobs SET idempotency_key = source_id || ':' || idempotency_key WHERE left(idempotency_key, length(source_id) + 1) <> source_id || ':'")
  await db.query("INSERT INTO memory_metadata (key, value) VALUES ('schema_version', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [String(MEMORY_INDEX_SCHEMA_VERSION)])
}
