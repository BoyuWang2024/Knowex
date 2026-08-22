/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { createHash } from 'node:crypto'
import type { MemoryFileProjection, MemorySnippetProjection } from './memory-index'
import { parseFactsFence } from './facts-fence'
import { buildLexicalTerms } from './memory-lexical'

export interface ProjectMemoryMarkdownFileInput {
  sourceId: string
  filePath: string
  markdown: string
  generation?: number
}

export function projectMemoryMarkdownFile(input: ProjectMemoryMarkdownFileInput): MemoryFileProjection {
  const fileSha256 = sha256Text(input.markdown)
  if (!isProjectableMarkdownPath(input.filePath)) {
    return { sourceId: input.sourceId, filePath: input.filePath, fileSha256, fenceVersion: 1, facts: [], snippets: [], generation: input.generation }
  }
  const parsed = parseFactsFence(input.markdown)
  const snippets = projectSnippets(input.markdown, input.filePath, parsed.facts.map((fact) => fact.id))
  return {
    sourceId: input.sourceId,
    filePath: input.filePath,
    fileSha256,
    fenceVersion: 1,
    facts: parsed.facts,
    snippets,
    generation: input.generation
  }
}

export function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function projectSnippets(markdown: string, filePath: string, factIds: string[]): MemorySnippetProjection[] {
  const withoutFences = markdown
    .replace(/<!-- KNOWEX:MEMORY:FACTS:START\b[\s\S]*?<!-- KNOWEX:MEMORY:FACTS:END -->/g, '')
    .replace(/<!-- KNOWEX:REGIONS:START -->|<!-- KNOWEX:REGIONS:END -->/g, '')
  return withoutFences
    .split(/\n{2,}/)
    .map((block) => block.replace(/^#+\s*/gm, '').replace(/^>\s?/gm, '').trim())
    .filter((block) => block.length >= 8)
    .slice(0, 50)
    .map((text, index) => ({
      id: `${sha256Text(`${filePath}:${index}:${text}`).slice(0, 32)}`,
      text: text.slice(0, 500),
      terms: buildLexicalTerms(text),
      factId: factIds[index] ?? factIds[0]
    }))
}

function isProjectableMarkdownPath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase()
  if (!normalized.endsWith('.md')) return false
  if (normalized.includes('/assets/') || normalized.includes('assets/')) return false
  if (normalized.includes('/videos/') || normalized.includes('notes/videos/')) return false
  return true
}
