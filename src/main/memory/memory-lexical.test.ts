/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import { buildLexicalTerms, normalizeLexicalText } from './memory-lexical'

describe('memory lexical terms', () => {
  it('normalizes English punctuation and produces stable terms', () => {
    expect(normalizeLexicalText('Transformer-based Memory, v2!')).toBe('transformer based memory v2')
    expect(buildLexicalTerms('Transformer-based Memory, v2!')).toEqual(expect.arrayContaining(['transformer', 'based', 'memory', 'v2']))
  })

  it('produces useful CJK bigrams without embeddings', () => {
    const terms = buildLexicalTerms('用户偏好中文回答')
    expect(terms).toEqual(expect.arrayContaining(['用户', '偏好', '中文', '回答']))
    expect(terms.join(' ')).not.toMatch(/embedding|vector/i)
  })

  it('mixes Chinese and English deterministically', () => {
    expect(buildLexicalTerms('Knowex 记忆 recall')).toEqual(buildLexicalTerms('knowex 记忆 recall'))
  })
})
