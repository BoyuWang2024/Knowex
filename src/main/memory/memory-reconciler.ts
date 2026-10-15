/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { readFile } from 'node:fs/promises'
import type { MemoryIndexPort } from './memory-index'
import { parseFactsFence } from './facts-fence'
import { projectMemoryMarkdownFile, sha256Text } from './memory-projection'
import type { MemorySourceRegistry } from './memory-source-registry'

export interface MemoryReconcileDiagnostic {
  code: 'missing_file' | 'structural_error' | 'invalid_row'
  message: string
}

export interface MemoryReconcileResult {
  status: 'reconciled' | 'missing' | 'structural_error'
  diagnostics: MemoryReconcileDiagnostic[]
}

export interface MemoryReconcilerOptions {
  registry: MemorySourceRegistry
  index: MemoryIndexPort
  beforeRead?(): Promise<void>
}

export class MemoryReconciler {
  constructor(private readonly options: MemoryReconcilerOptions) {}

  async reconcileFile(filePath: string): Promise<MemoryReconcileResult> {
    await this.options.beforeRead?.()
    const source = this.options.registry.get(filePath)
    if (!source || source.trashed) return { status: 'missing', diagnostics: [{ code: 'missing_file', message: 'Memory source is not registered or is trashed.' }] }
    let markdown: string
    try {
      markdown = await readFile(source.filePath, 'utf8')
    } catch {
      return { status: 'missing', diagnostics: [{ code: 'missing_file', message: 'Memory source file is missing.' }] }
    }
    try {
      const parsed = parseFactsFence(markdown)
      const projection = projectMemoryMarkdownFile({ sourceId: source.sourceId, filePath: source.filePath, markdown })
      await this.options.index.replaceFileProjection?.(projection)
      return {
        status: 'reconciled',
        diagnostics: parsed.diagnostics.map((diagnostic) => ({ code: 'invalid_row', message: diagnostic.message }))
      }
    } catch (error) {
      return {
        status: 'structural_error',
        diagnostics: [{ code: 'structural_error', message: error instanceof Error ? error.message : 'Memory facts fence is structurally invalid.' }]
      }
    }
  }

  async reconcileAll(): Promise<MemoryReconcileResult[]> {
    await this.options.beforeRead?.()
    return await Promise.all(this.options.registry.list().map((source) => this.reconcileFile(source.filePath)))
  }

  async isFresh(input: { factId: string }): Promise<boolean> {
    await this.options.beforeRead?.()
    const indexed = await this.options.index.getFact?.(input.factId)
    if (!indexed) return false
    for (const source of this.options.registry.list().filter((item) => item.sourceId === indexed.sourceId && !item.trashed)) {
      try {
        const markdown = await readFile(source.filePath, 'utf8')
        const currentSha = sha256Text(markdown)
        if (await this.options.index.isFresh?.({ factId: input.factId, fileSha256: currentSha })) return true
      } catch {
        // A registered sibling may have been removed externally. It must not
        // hide a valid indexed document in the same workspace.
        continue
      }
    }
    return false
  }
}
