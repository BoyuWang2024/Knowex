/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { join } from 'node:path'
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
    return this.sources.get(filePath) ?? [...this.sources.values()].find((source) => join(source.root, source.relativePath) === filePath)
  }

  list(): RegisteredMemorySource[] {
    return [...this.sources.values()]
  }
}
