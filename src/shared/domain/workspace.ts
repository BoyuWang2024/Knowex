/** Workspace persistence contract; v2 carries stable identity plus additive document, annotation, Memory, and Video indexes. */
import type { DocumentRecord } from './document'
import type { RegionRecord, TrashedRegionRecord } from './annotation'
import type { TranscriptSegment, VideoKnowledgeItem, VideoRecord } from './video'

export interface WorkspaceIndexV1 {
  version: 1
  documents: DocumentRecord[]
  regions: RegionRecord[]
  trash?: TrashedRegionRecord[]
  videos?: VideoRecord[]
  videoKnowledgeItems?: VideoKnowledgeItem[]
  transcriptSegments?: TranscriptSegment[]
  updatedAt: string
}

export interface WorkspaceIndex {
  /** Optional additive field: older v2 indexes are read as an empty library. */
  libraryFolders?: import('./library').LibraryFolder[]
  version: 2
  workspaceId: string
  documents: DocumentRecord[]
  localFolders?: import('./document').LocalFolder[]
  regions: RegionRecord[]
  trash: TrashedRegionRecord[]
  videos: VideoRecord[]
  videoKnowledgeItems: VideoKnowledgeItem[]
  transcriptSegments: TranscriptSegment[]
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
