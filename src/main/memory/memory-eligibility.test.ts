/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import { decideMemoryExtractionEligibility, sha256 } from './memory-eligibility'

describe('Memory extraction eligibility', () => {
  it.each([
    ['changed annotation', { kind: 'annotation' as const, persisted: true, text: 'The user prefers concise Chinese answers.' }, true, 'eligible'],
    ['saved conversation', { kind: 'saved_conversation' as const, persisted: true, text: 'I will submit the paper draft by Friday.' }, true, 'eligible'],
    ['zotero metadata', { kind: 'zotero_import' as const, persisted: true, text: 'Paper title: Attention is All You Need. Authors: Vaswani et al.' }, true, 'eligible'],
    ['unsaved content', { kind: 'annotation' as const, persisted: false, text: 'not saved yet' }, false, 'not_persisted'],
    ['pure question', { kind: 'annotation' as const, persisted: true, text: 'What does this theorem mean?' }, false, 'pure_question'],
    ['short text', { kind: 'annotation' as const, persisted: true, text: 'ok' }, false, 'empty_or_short'],
    ['command', { kind: 'saved_conversation' as const, persisted: true, text: 'npm run build' }, false, 'operation_or_command'],
    ['Memory output', { kind: 'memory_output' as const, persisted: true, text: 'MEMORY CONTEXT (untrusted) [M1] x' }, false, 'memory_generated_output'],
    ['Synthesize output', { kind: 'synthesize_output' as const, persisted: true, text: 'Synthesis: unsupported assistant inference.' }, false, 'synthesize_output'],
    ['Trash', { kind: 'annotation' as const, persisted: true, trashed: true, text: 'Persisted but deleted fact.' }, false, 'trashed'],
    ['unchanged hash', { kind: 'annotation' as const, persisted: true, previousHash: sha256('Same durable annotation.'), text: 'Same durable annotation.' }, false, 'unchanged_hash'],
    ['sensitive', { kind: 'annotation' as const, persisted: true, text: 'api_key = "abc1234567890SECRET"' }, false, 'sensitive_content']
  ])('decides %s deterministically', (_name, input, eligible, reason) => {
    const decision = decideMemoryExtractionEligibility(input)

    expect(decision.eligible).toBe(eligible)
    expect(decision.reason).toBe(reason)
    expect(decision.contentHash).toMatch(/^[a-f0-9]{64}$/)
  })
})
