/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { readFile } from 'node:fs/promises'
import type { MemoryIndexPort } from './memory-index'
import { projectMemoryMarkdownFile } from './memory-projection'
import type { MemorySourceRegistry } from './memory-source-registry'
import type { MemoryDiagnostic } from './memory-diagnostics'

export interface MemoryRebuildServiceOptions {
  registry: MemorySourceRegistry
  index: MemoryIndexPort
  beforeRead?(): Promise<void>
}

export interface MemoryRebuildResult {
  status: 'completed' | 'failed'
  reason: string
  projectedFiles: number
  diagnostics: MemoryDiagnostic[]
}

export class MemoryRebuildService {
  constructor(private readonly options: MemoryRebuildServiceOptions) {}

  async rebuild(reason: string): Promise<MemoryRebuildResult> {
    await this.options.beforeRead?.()
    const diagnostics: MemoryDiagnostic[] = []
    const projections = []
    for (const source of this.options.registry.list().filter((item) => !item.trashed)) {
      try {
        const markdown = await readFile(source.filePath, 'utf8')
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
    if (diagnostics.length) return { status: 'failed', reason, projectedFiles: 0, diagnostics }
    for (const projection of projections) {
      await this.options.index.replaceFileProjection?.(projection)
    }
    return { status: 'completed', reason, projectedFiles: projections.length, diagnostics: [] }
  }
}
