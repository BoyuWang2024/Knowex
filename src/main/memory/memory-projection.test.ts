/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import type { MemoryFact } from '../../shared/domain/memory'
import { projectMemoryMarkdownFile } from './memory-projection'
import { renderFactsFence } from './facts-fence'

const fact: MemoryFact = {
  id: 'mem_123e4567-e89b-12d3-a456-426614174000',
  layer: 'research',
  sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
  documentId: 'doc-1',
  claim: '中文 memory recall finds paper evidence.',
  kind: 'fact',
  entitySlugs: ['memory', '论文'],
  confidence: 0.9,
  notability: 'high',
  visibility: 'source',
  state: 'active',
  evidenceLevel: 'direct_quote',
  provenance: {
    type: 'annotation',
    sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
    documentId: 'doc-1',
    regionId: 'note-1',
    pageOrSlide: 3,
    evidenceSha256: 'a'.repeat(64)
  },
  createdAt: '2026-08-15T00:00:00.000Z'
}

describe('memory projection', () => {
  it('projects facts and bounded snippets from a Markdown Memory file', () => {
    const markdown = [
      '# Paper note',
      '',
      renderFactsFence([fact]),
      '',
      '<!-- KNOWEX:REGIONS:START -->',
      '> Evidence sentence for memory recall.',
      '',
      '#### 提问',
      '',
      '什么是 recall?',
      '',
      '#### AI 回答',
      '',
      'Recall retrieves grounded evidence.',
      '<!-- KNOWEX:REGIONS:END -->'
    ].join('\n')
    const projection = projectMemoryMarkdownFile({
      sourceId: fact.sourceId,
      filePath: 'notes/doc-1.md',
      markdown
    })
    expect(projection.facts).toHaveLength(1)
    expect(projection.fileSha256).toMatch(/^[a-f0-9]{64}$/)
    expect(projection.snippets.map((snippet) => snippet.text).join('\n')).toContain('Evidence sentence')
    expect(projection.snippets.flatMap((snippet) => snippet.terms)).toEqual(expect.arrayContaining(['recall', '什么']))
  })

  it('does not project unrelated binary/PDF/video marker content', () => {
    const projection = projectMemoryMarkdownFile({
      sourceId: fact.sourceId,
      filePath: 'assets/video-captures/frame.png',
      markdown: '%PDF-1.7 binary bytes video transcript'
    })
    expect(projection.facts).toEqual([])
    expect(projection.snippets).toEqual([])
  })
})
