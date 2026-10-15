import type { RegionRecord } from './annotation'

export type DocumentKind = 'pdf' | 'ppt' | 'pptx'
export type DocumentSource = 'local' | 'zotero'
export type ReadingMode = 'single' | 'continuous'

export interface DocumentRecord {
  id: string
  title: string
  kind: DocumentKind
  source: DocumentSource
  sourcePath?: string
  sourceName: string
  zoteroItemKey?: string
  zoteroParentItemKey?: string
  zoteroExportNoteKey?: string
  collectionPath?: string[]
  openedAt: string
}

export interface OpenDocumentResult {
  document: DocumentRecord
  bytes: Uint8Array
  regions: RegionRecord[]
  workspacePath?: string
}

/** Explicitly picked local roots; removing one never removes its disk contents. */
export interface LocalFolder { id: string; name: string; path: string; addedAt: string }
export interface LocalFolderEntry { name: string; relativePath: string; kind: 'folder' | 'document'; documentKind?: DocumentKind }
export interface LocalFolderListing { entries: LocalFolderEntry[]; truncated: boolean }
