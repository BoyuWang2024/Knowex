/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import type { MemoryFact } from '../../shared/domain/memory'

export interface MemorySnippetProjection {
  id: string
  text: string
  terms: string[]
  factId?: string
}

export interface MemoryFileProjection {
  sourceId: string
  filePath: string
  fileSha256: string
  fenceVersion: number
  facts: MemoryFact[]
  snippets: MemorySnippetProjection[]
  generation?: number
}

export interface MemoryIndexedSearchResult {
  fact: MemoryFact
  filePath: string
  fileSha256: string
  terms: string[]
  score: number
}

export interface MemoryFreshnessInput {
  factId: string
  fileSha256: string
}

export interface MemoryIndexPort {
  upsertFact(fact: MemoryFact): Promise<void>
  deleteFact(factId: string): Promise<void>
  initialize?(): Promise<void>
  close?(): Promise<void>
  replaceFileProjection?(input: MemoryFileProjection): Promise<void>
  replaceScopeProjections?(sourceIds: string[], projections: MemoryFileProjection[]): Promise<void>
  getFact?(factId: string): Promise<MemoryFact | undefined>
  listFacts?(): Promise<MemoryFact[]>
  searchFacts?(terms: string[], options?: { sourceIds?: string[]; limit?: number }): Promise<MemoryIndexedSearchResult[]>
  isFresh?(input: MemoryFreshnessInput): Promise<boolean>
  deleteDerivedIndex?(): Promise<void>
}
