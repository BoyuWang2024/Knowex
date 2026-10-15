/** Routes Memory facts to canonical Markdown files while keeping brain identity separate from workspace identity. */
import { join } from 'node:path'
import type { MemoryLayer, MemoryProvenance } from '../../shared/domain/memory'
import type { DocumentRecord, RegionRecord, WorkspaceIdentity } from '../../shared/domain/models'
import { documentNotePath } from '../notes/markdown-note-service'

export interface MemoryScopeRoute {
  layer: MemoryLayer
  filePath: string
  root: string
  sourceId: string
  documentId?: string
  provenance: Pick<MemoryProvenance, 'sourceId' | 'documentId' | 'regionId' | 'pageOrSlide'>
}

export interface MemoryScopeInput {
  layer: MemoryLayer
  documentId?: string
  regionId?: string
}

export interface MemoryScopeRouterRepository {
  getWorkspaceIdentity(): Promise<WorkspaceIdentity>
  getDocument?(documentId: string): Promise<DocumentRecord>
  getRegion?(regionId: string): Promise<RegionRecord>
}

export interface MemoryScopeRouterOptions {
  repository: MemoryScopeRouterRepository
  profileRoot: string
  brainId: string | (() => Promise<string>)
}

export class MemoryScopeRouter {
  constructor(private readonly options: MemoryScopeRouterOptions) {}

  async resolve(input: MemoryScopeInput): Promise<MemoryScopeRoute> {
    if (input.layer === 'profile') {
      const brainId = await this.brainId()
      return {
        layer: 'profile',
        root: this.options.profileRoot,
        filePath: join(this.options.profileRoot, 'memory', 'profile.md'),
        sourceId: brainId,
        provenance: { sourceId: brainId }
      }
    }

    const identity = await this.options.repository.getWorkspaceIdentity()
    if (input.layer === 'workspace') {
      return {
        layer: 'workspace',
        root: identity.workspacePath,
        filePath: join(identity.workspacePath, 'memory', 'workspace.md'),
        sourceId: identity.workspaceId,
        provenance: { sourceId: identity.workspaceId }
      }
    }

    if (!input.documentId) throw new Error('Research Memory requires a trusted document ID.')
    if (!this.options.repository.getDocument) throw new Error('Research Memory requires document repository access.')
    const document = await this.options.repository.getDocument(input.documentId)
    let region: RegionRecord | undefined
    if (input.regionId) {
      if (!this.options.repository.getRegion) throw new Error('Research Memory requires Region repository access.')
      region = await this.options.repository.getRegion(input.regionId)
      if (region.asset.anchor.documentId !== document.id) throw new Error('Region does not belong to the selected document.')
    }
    const current = await this.options.repository.getWorkspaceIdentity()
    if (current.workspaceId !== identity.workspaceId || current.workspacePath !== identity.workspacePath) throw new Error('Workspace changed while resolving Memory evidence. Retry in the current workspace.')
    return {
      layer: 'research',
      root: identity.workspacePath,
      filePath: documentNotePath(identity.workspacePath, document),
      sourceId: identity.workspaceId,
      documentId: document.id,
      provenance: {
        sourceId: identity.workspaceId,
        documentId: document.id,
        regionId: region?.note.id,
        pageOrSlide: region?.asset.anchor.pageOrSlide
      }
    }
  }

  private async brainId(): Promise<string> {
    return typeof this.options.brainId === 'string' ? this.options.brainId : await this.options.brainId()
  }
}
