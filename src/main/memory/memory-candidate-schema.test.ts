/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import { parseMemoryExtractionCandidates } from './memory-candidate-schema'

describe('Memory extraction candidate schema', () => {
  it('accepts no candidates when the source contains nothing durable to remember', () => {
    expect(parseMemoryExtractionCandidates('{"candidates":[]}', 'A temporary note.')).toEqual([])
  })
  it('accepts strict grounded JSON candidates', () => {
    const candidates = parseMemoryExtractionCandidates(JSON.stringify({
      candidates: [{
        claim: 'User prefers concise summaries.',
        kind: 'preference',
        evidenceQuote: 'prefers concise summaries',
        confidence: 0.8,
        entitySlugs: ['user']
      }]
    }), 'The note says the user prefers concise summaries.')

    expect(candidates).toHaveLength(1)
  })

  it.each([
    ['commentary', 'Here is JSON {"candidates":[]}'],
    ['fence', '```json\n{"candidates":[]}\n```'],
    ['unknown field', '{"candidates":[{"claim":"x","kind":"fact","evidenceQuote":"x","confidence":1,"sourceId":"fake"}]}'],
    ['too many', JSON.stringify({ candidates: Array.from({ length: 11 }, () => ({ claim: 'x', kind: 'fact', evidenceQuote: 'x', confidence: 1 })) })],
    ['ungrounded', '{"candidates":[{"claim":"x","kind":"fact","evidenceQuote":"not in source","confidence":1}]}']
  ])('rejects %s', (_name, raw) => {
    expect(() => parseMemoryExtractionCandidates(raw, 'x')).toThrow()
  })
})
