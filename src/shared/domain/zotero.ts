import type { OpenDocumentResult } from './document'

export interface ZoteroAttachment {
  key: string
  parentItemKey?: string
  title: string
  attachmentTitle: string
  filename: string
  contentType: string
  creators?: string
  year?: string
}

export interface ZoteroOpenOptions {
  importAnnotations: boolean
  exportKnowex: boolean
}

export interface ZoteroOpenResult {
  result: OpenDocumentResult
  importedCount: number
  exportedCount: number
}

export interface ZoteroConnectionStatus {
  state: 'ready' | 'disabled' | 'offline' | 'unsupported' | 'error'
  message: string
  clientVersion?: string
  apiVersion?: string
  schemaVersion?: string
}
