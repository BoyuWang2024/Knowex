/** Discovers existing canonical Memory Markdown sources without scanning outside the configured app/workspace roots. */
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import type { DocumentRecord, WorkspaceIdentity } from '../../shared/domain/models'
import { documentNotePath } from '../notes/markdown-note-service'
import type { MemorySourceRegistry } from './memory-source-registry'

export interface MemorySourceDiscoveryRepository {
  getWorkspaceIdentity(): Promise<WorkspaceIdentity>
  listDocuments?(): Promise<DocumentRecord[]>
}

export interface MemorySourceDiscoveryOptions {
  registry: MemorySourceRegistry
  repository: MemorySourceDiscoveryRepository
  profileRoot: string
  brainId: string | (() => Promise<string>)
}

export class MemorySourceDiscoveryService {
  private generation = 0
  private latest?: Promise<number>
  constructor(private readonly options: MemorySourceDiscoveryOptions) {}

  async discover(): Promise<number> {
    let pending = this.discoverCurrent(++this.generation)
    this.latest = pending
    let registered = await pending
    // A superseded caller must wait for the newer scope instead of reading the
    // previous workspace while that discovery is still resolving its identity.
    while (this.latest !== pending) {
      pending = this.latest!
      registered = await pending
    }
    return registered
  }

  private async discoverCurrent(generation: number): Promise<number> {
    let registered = 0
    const brainId = typeof this.options.brainId === 'string' ? this.options.brainId : await this.options.brainId()
    const identity = await this.options.repository.getWorkspaceIdentity().catch(() => undefined)
    if (generation !== this.generation) return 0
    this.options.registry.setActiveScopes([
      { sourceId: brainId, root: this.options.profileRoot },
      ...identity ? [{ sourceId: identity.workspaceId, root: identity.workspacePath }] : []
    ])
    registered += await this.registerIfPresent({
      sourceId: brainId,
      root: this.options.profileRoot,
      filePath: join(this.options.profileRoot, 'memory', 'profile.md'),
      kind: 'profile'
    })
    try {
      if (!identity) return registered
      registered += await this.registerIfPresent({
        sourceId: identity.workspaceId,
        root: identity.workspacePath,
        filePath: join(identity.workspacePath, 'memory', 'workspace.md'),
        kind: 'workspace'
      })
      const documents = await this.options.repository.listDocuments?.() ?? []
      if (generation !== this.generation) return registered
      for (const document of documents) {
        registered += await this.registerIfPresent({
          sourceId: identity.workspaceId,
          root: identity.workspacePath,
          filePath: documentNotePath(identity.workspacePath, document),
          kind: 'research',
          documentId: document.id
        })
      }
    } catch {
      // A missing workspace is a normal app state; Memory discovery stays fail-open until one is selected.
    }
    return registered
  }

  private async registerIfPresent(input: Parameters<MemorySourceRegistry['register']>[0]): Promise<number> {
    try {
      await access(input.filePath)
      await this.options.registry.register(input)
      return 1
    } catch {
      return 0
    }
  }
}
