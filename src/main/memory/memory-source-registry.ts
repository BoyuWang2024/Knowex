/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { join, resolve } from 'node:path'
import { resolvePathInsideRoot } from './memory-path-policy'

export type MemoryRegisteredSourceKind = 'profile' | 'workspace' | 'research'

export interface RegisterMemorySourceInput {
  sourceId: string
  root: string
  filePath: string
  kind: MemoryRegisteredSourceKind
  documentId?: string
  trashed?: boolean
}

export interface RegisteredMemorySource extends RegisterMemorySourceInput {
  relativePath: string
}

export class MemorySourceRegistry {
  private readonly sources = new Map<string, RegisteredMemorySource>()
  private activeScopes?: Set<string>
  private scopeSourceIds?: Set<string>

  setActiveScopes(scopes: Array<{ sourceId: string; root: string }>): void {
    this.activeScopes = new Set(scopes.map(scopeKey))
    this.scopeSourceIds = new Set(scopes.map(scope => scope.sourceId))
  }

  async register(input: RegisterMemorySourceInput): Promise<RegisteredMemorySource> {
    const resolved = await resolvePathInsideRoot({ root: input.root, targetPath: input.filePath })
    const source: RegisteredMemorySource = {
      ...input,
      filePath: resolved.targetPath,
      relativePath: resolved.relativePath
    }
    this.sources.set(resolved.targetPath, source)
    return source
  }

  get(filePath: string): RegisteredMemorySource | undefined {
    return this.list().find(source => source.filePath === filePath || join(source.root, source.relativePath) === filePath)
  }

  list(): RegisteredMemorySource[] {
    return [...this.sources.values()].filter(source => !this.activeScopes || this.activeScopes.has(scopeKey(source)))
  }

  /** Scope identity survives an empty registry after restart or external file
   * deletion, so rebuilding can remove obsolete projections for that scope. */
  sourceIds(): string[] { return [...(this.scopeSourceIds ?? new Set([...this.sources.values()].map(source => source.sourceId)))] }
}

function scopeKey(scope: { sourceId: string; root: string }): string {
  const path = resolve(scope.root)
  return `${scope.sourceId}:${process.platform === 'win32' ? path.toLowerCase() : path}`
}
