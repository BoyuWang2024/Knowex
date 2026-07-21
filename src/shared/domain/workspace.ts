import type { DocumentRecord } from './document'
import type { RegionRecord } from './annotation'

export interface WorkspaceIndex {
  version: 1
  documents: DocumentRecord[]
  regions: RegionRecord[]
  updatedAt: string
}

export interface WorkspaceStatus {
  path: string | null
  ready: boolean
}

export interface WorkspacePaths {
  workspacePath: string | null
  notesDirectory: string | null
  documentNotePath: string | null
}
