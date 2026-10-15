/** Shared lexical rules for the derived index and canonical Markdown fallback.
 * Both paths must match the same claims and metadata, including Chinese terms. */
import type { MemoryFact } from '../../shared/domain/memory'

/** Scores query terms without I/O; metadata and normalized claim text use the
 * same representation whether a database row exists or not. */
export function scoreMemoryFact(fact: MemoryFact, queryTerms: string[]): number {
  const terms = new Set(buildLexicalTerms([fact.claim, fact.entitySlugs.join(' '), fact.kind, fact.notability].join(' ')))
  const claim = normalizeLexicalText(fact.claim)
  return queryTerms.reduce((score, term) => score + (terms.has(term) || claim.includes(term) ? 1 : 0), 0)
}

export function normalizeLexicalText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildLexicalTerms(value: string): string[] {
  const normalized = normalizeLexicalText(value)
  const terms = new Set<string>()
  for (const token of normalized.split(' ').filter(Boolean)) {
    if (containsCjk(token)) {
      for (const bigram of cjkBigrams(token)) terms.add(bigram)
      if (token.length <= 12) terms.add(token)
    } else {
      terms.add(token)
    }
  }
  return [...terms].sort()
}

function containsCjk(value: string): boolean {
  return /\p{Script=Han}/u.test(value)
}

function cjkBigrams(value: string): string[] {
  const chars = [...value]
  if (chars.length <= 2) return [value]
  const grams: string[] = []
  for (let index = 0; index < chars.length - 1; index += 1) {
    grams.push(`${chars[index]}${chars[index + 1]}`)
  }
  return grams
}
