/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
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
