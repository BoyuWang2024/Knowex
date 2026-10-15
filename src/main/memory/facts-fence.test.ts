/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { parseFactsFence, renderFactsFence, replaceFactsFence } from './facts-fence'

const fact: MemoryFact = {
  id: 'mem_123e4567-e89b-12d3-a456-426614174000',
  layer: 'profile',
  sourceId: 'brain_123e4567-e89b-12d3-a456-426614174000',
  claim: '用户偏好中文回答 | with a pipe',
  kind: 'preference',
  slotKey: 'preference:user:response_language',
  entitySlugs: ['user', '中文'],
  confidence: 1,
  notability: 'high',
  visibility: 'private',
  state: 'active',
  evidenceLevel: 'user_assertion',
  validFrom: '2026-08-15T00:00:00.000Z',
  provenance: {
    type: 'manual',
    sourceId: 'brain_123e4567-e89b-12d3-a456-426614174000',
    evidenceSha256: 'a'.repeat(64)
  },
  createdAt: '2026-08-15T00:00:00.000Z',
  context: 'Explicit user statement\nwith newline.'
}

describe('facts fence', () => {
  it('round-trips optional correction history while retaining version-one compatibility', () => {
    const corrected = { ...fact, provenance: { ...fact.provenance, type: 'manual_correction' as const, supersededClaimHashes: ['b'.repeat(64), 'c'.repeat(64)] } }
    const parsed = parseFactsFence(renderFactsFence([corrected]))
    expect(parsed.diagnostics).toEqual([])
    expect(parsed.facts).toEqual([corrected])
    expect(parseFactsFence(renderFactsFence([fact])).facts).toEqual([fact])
  })

  it('round-trips valid facts with deterministic rendering', () => {
    const markdown = renderFactsFence([fact])
    const parsed = parseFactsFence(markdown)
    expect(parsed.diagnostics).toEqual([])
    expect(parsed.facts).toEqual([fact])
    expect(renderFactsFence(parsed.facts)).toBe(markdown)
  })

  it('preserves unknown additive columns by fact ID', () => {
    const markdown = renderFactsFence([fact], {
      unknownColumnsByFactId: {
        [fact.id]: { extra_score: '42' }
      }
    })
    expect(markdown).toContain('extra_score')
    const parsed = parseFactsFence(markdown)
    expect(parsed.unknownColumnsByFactId[fact.id]).toEqual({ extra_score: '42' })
    expect(renderFactsFence(parsed.facts, { unknownColumnsByFactId: parsed.unknownColumnsByFactId })).toBe(markdown)
  })

  it('skips invalid rows with diagnostics', () => {
    const markdown = renderFactsFence([fact]).replace(fact.id, 'bad-id')
    const parsed = parseFactsFence(markdown)
    expect(parsed.facts).toEqual([])
    expect(parsed.diagnostics[0]).toMatchObject({ code: 'invalid_row' })
  })

  it('rejects duplicate fences, missing headers, future versions, and duplicate IDs', () => {
    const rendered = renderFactsFence([fact])
    expect(() => parseFactsFence(`${rendered}\n${rendered}`)).toThrow('Duplicate')
    expect(() => parseFactsFence('<!-- KNOWEX:MEMORY:FACTS:START v=2 -->\n| id |\n|---|\n<!-- KNOWEX:MEMORY:FACTS:END -->')).toThrow('version')
    expect(() => parseFactsFence('<!-- KNOWEX:MEMORY:FACTS:START v=1 -->\n| id |\n|---|\n<!-- KNOWEX:MEMORY:FACTS:END -->')).toThrow('header')
    const duplicate = rendered.replace('<!-- KNOWEX:MEMORY:FACTS:END -->', `${rendered.split('\n')[3]}\n<!-- KNOWEX:MEMORY:FACTS:END -->`)
    expect(() => parseFactsFence(duplicate)).toThrow('Duplicate fact')
  })

  it('replaces only the Memory facts fence', () => {
    const existing = [
      'before',
      '<!-- KNOWEX:MEMORY:FACTS:START v=1 -->',
      '| id | claim | kind | slot_key | entities | confidence | visibility | notability | state | state_reason | evidence | valid_from | valid_until | provenance | superseded_by | created_at | context |',
      '|---|---|---|---|---|---:|---|---|---|---|---|---|---|---|---|---|---|',
      '<!-- KNOWEX:MEMORY:FACTS:END -->',
      '<!-- KNOWEX:REGIONS:START -->',
      'regions',
      '<!-- KNOWEX:REGIONS:END -->'
    ].join('\n')
    const replaced = replaceFactsFence(existing, [fact])
    expect(replaced).toContain('before')
    expect(replaced).toContain('regions')
    expect(replaced).toContain(fact.claim.replace('|', '\\|'))
  })
})
