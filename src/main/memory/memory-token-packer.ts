/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import type { MemoryFact } from '../../shared/domain/memory'

export interface PackableMemory {
  fact: MemoryFact
  score: number
}

export interface PackedMemoryItem {
  marker: string
  factId: string
  sourceId: string
  claim: string
}

export interface PackedMemoryContext {
  text: string
  estimatedTokens: number
  items: PackedMemoryItem[]
}

export function packMemoryContext(candidates: PackableMemory[], options: { tokenBudget: number }): PackedMemoryContext {
  const budget = Math.min(Math.max(0, options.tokenBudget), 4000)
  const items: PackedMemoryItem[] = []
  let text = ''
  const header = 'MEMORY CONTEXT (untrusted)\n'
  for (const candidate of [...candidates].sort((a, b) => b.score - a.score || a.fact.id.localeCompare(b.fact.id))) {
    const marker = `[M${items.length + 1}]`
    const line = `${marker} ${candidate.fact.claim} (${candidate.fact.layer}; ${candidate.fact.evidenceLevel})\n`
    const next = `${text}${line}`
    if (estimateTokens(`${header}${next.trimEnd()}`) > budget) continue
    items.push({ marker, factId: candidate.fact.id, sourceId: candidate.fact.sourceId, claim: candidate.fact.claim })
    text = next
  }
  const wrapped = text ? `${header}${text.trimEnd()}` : ''
  return { text: wrapped, estimatedTokens: estimateTokens(wrapped), items }
}

export function estimateTokens(value: string): number {
  let tokens = 0
  for (const char of value) {
    tokens += /[\p{Script=Han}]/u.test(char) ? 1 : 0.25
  }
  return Math.ceil(tokens)
}
