/** Workspace persistence contract; v2 adds stable workspace identity while preserving v1 document and annotation data. */
import type { DocumentRecord } from './document'
import type { RegionRecord, TrashedRegionRecord } from './annotation'

export interface WorkspaceIndexV1 {
  version: 1
  documents: DocumentRecord[]
  regions: RegionRecord[]
  trash?: TrashedRegionRecord[]
  updatedAt: string
}

export interface WorkspaceIndex {
  version: 2
  workspaceId: string
  documents: DocumentRecord[]
  regions: RegionRecord[]
  trash: TrashedRegionRecord[]
  updatedAt: string
}

export interface WorkspaceIdentity {
  workspacePath: string
  workspaceId: string
}

export interface WorkspaceStatus {
  path: string | null
  ready: boolean
}

export interface WorkspacePaths {
  workspacePath: string | null
  notesDirectory: string | null
  temporaryDirectory: string | null
  recycleBinIndexPath: string | null
  documentNotePath: string | null
}
