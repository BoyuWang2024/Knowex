/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { readFile } from 'node:fs/promises'
import type { MemoryIndexPort } from './memory-index'
import { projectMemoryMarkdownFile } from './memory-projection'
import type { MemorySourceRegistry } from './memory-source-registry'
import type { MemoryDiagnostic } from './memory-diagnostics'
import { parseFactsFence } from './facts-fence'
import type { MemoryRebuildResult } from '../../shared/domain/memory'
export type { MemoryRebuildResult } from '../../shared/domain/memory'

export interface MemoryRebuildServiceOptions {
  registry: MemorySourceRegistry
  index: MemoryIndexPort
  beforeRead?(): Promise<void>
}

export class MemoryRebuildService {
  constructor(private readonly options: MemoryRebuildServiceOptions) {}

  async rebuild(reason: string): Promise<MemoryRebuildResult> {
    await this.options.beforeRead?.()
    const diagnostics: MemoryDiagnostic[] = []
    const projections = []
    const sourceIds = this.options.registry.sourceIds()
    for (const source of this.options.registry.list().filter((item) => !item.trashed)) {
      try {
        const markdown = await readFile(source.filePath, 'utf8')
        const parsed = parseFactsFence(markdown)
        diagnostics.push(...parsed.diagnostics.map(diagnostic => ({ code: 'invalid_row', message: diagnostic.message, sourceId: source.sourceId, filePath: source.filePath })))
        projections.push(projectMemoryMarkdownFile({ sourceId: source.sourceId, filePath: source.filePath, markdown }))
      } catch (error) {
        diagnostics.push({
          code: error instanceof Error && 'code' in error && error.code === 'ENOENT' ? 'missing_file' : 'structural_error',
          message: error instanceof Error ? error.message : 'Memory source could not be projected.',
          sourceId: source.sourceId,
          filePath: source.filePath
        })
      }
    }
    if (diagnostics.some(diagnostic => diagnostic.code !== 'missing_file')) return { status: 'failed', reason, projectedFiles: 0, diagnostics }
    try {
      if (!this.options.index.replaceScopeProjections) throw new Error('Atomic Memory index rebuild is unavailable.')
      await this.options.index.replaceScopeProjections(sourceIds, projections)
    } catch (error) {
      diagnostics.push({ code: 'index_error', message: error instanceof Error ? error.message : 'Memory index could not be replaced.' })
      return { status: 'failed', reason, projectedFiles: 0, diagnostics }
    }
    return { status: 'completed', reason, projectedFiles: projections.length, diagnostics }
  }
}
