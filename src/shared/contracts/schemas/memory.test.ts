/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import {
  memoryFactSchema,
  memorySettingsSchema,
  rememberMemoryInputSchema,
  updateMemoryNotabilityInputSchema
} from './memory'

const validFact = {
  id: 'mem_123e4567-e89b-12d3-a456-426614174000',
  layer: 'profile',
  sourceId: 'brain_123e4567-e89b-12d3-a456-426614174000',
  claim: 'User prefers Chinese answers.',
  kind: 'preference',
  entitySlugs: ['user'],
  confidence: 1,
  notability: 'high',
  visibility: 'private',
  state: 'active',
  evidenceLevel: 'user_assertion',
  provenance: {
    type: 'manual',
    sourceId: 'brain_123e4567-e89b-12d3-a456-426614174000',
    evidenceSha256: 'a'.repeat(64)
  },
  createdAt: '2026-08-15T00:00:00.000Z'
}

describe('Memory schemas', () => {
  it('accepts a bounded valid fact', () => {
    expect(memoryFactSchema.parse(validFact)).toEqual(validFact)
  })

  it('rejects unknown fields and hard-bound violations', () => {
    expect(() => memoryFactSchema.parse({ ...validFact, extra: true })).toThrow()
    expect(() => memoryFactSchema.parse({ ...validFact, claim: 'x'.repeat(1001) })).toThrow()
    expect(() => memoryFactSchema.parse({ ...validFact, slotKey: 'x'.repeat(161) })).toThrow()
    expect(() => memoryFactSchema.parse({ ...validFact, entitySlugs: Array.from({ length: 9 }, (_, index) => `entity-${index}`) })).toThrow()
  })

  it('rejects invalid IDs, dates, states, confidence, and provenance hashes', () => {
    expect(() => memoryFactSchema.parse({ ...validFact, id: 'mem_1' })).toThrow()
    expect(() => memoryFactSchema.parse({ ...validFact, state: 'deleted' })).toThrow()
    expect(() => memoryFactSchema.parse({ ...validFact, confidence: 1.1 })).toThrow()
    expect(() => memoryFactSchema.parse({ ...validFact, createdAt: 'today' })).toThrow()
    expect(() => memoryFactSchema.parse({ ...validFact, provenance: { ...validFact.provenance, evidenceSha256: 'abc' } })).toThrow()
  })

  it('defaults all settings to disabled without an extraction connection', () => {
    const parsed = memorySettingsSchema.parse({})
    expect(parsed.enabled).toBe(false)
    expect(parsed.injectIntoAI).toBe(false)
    expect(parsed.extractionConnectionId).toBeUndefined()
    expect(parsed.backgroundExtraction.enabled).toBe(false)
    expect(parsed.backgroundExtraction.paused).toBe(true)
  })

  it('rejects privileged protocol input with unknown renderer data', () => {
    expect(() => rememberMemoryInputSchema.parse({
      layer: 'profile',
      claim: 'Remember this',
      kind: 'preference',
      provenance: { type: 'manual', evidenceSha256: 'b'.repeat(64) },
      rendererPath: 'C:/Users/me/secret.md'
    })).toThrow()
  })

  it('bounds protocol DTOs', () => {
    expect(updateMemoryNotabilityInputSchema.parse({
      factId: validFact.id,
      notability: 'low'
    })).toEqual({
      factId: validFact.id,
      notability: 'low'
    })
    expect(() => updateMemoryNotabilityInputSchema.parse({ factId: 'x', notability: 'low' })).toThrow()
  })
})
