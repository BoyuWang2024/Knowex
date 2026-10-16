/** Evidence and additive conversation metadata; old records remain readable without fabricated history. */
export type AnnotationKind = 'snapshot' | 'highlight' | 'underline' | 'note' | 'zotero'
export type AnnotationColor = 'yellow' | 'red' | 'green' | 'blue' | 'purple' | 'magenta' | 'orange' | 'gray'

export interface NormalizedRect {
  x: number
  y: number
  width: number
  height: number
}

export interface RegionAnchor {
  documentId: string
  pageOrSlide: number
  rect: NormalizedRect
  zoomAtCapture: number
}

export interface RegionAsset {
  id: string
  kind?: AnnotationKind
  relativePath?: string
  mimeType?: 'image/png'
  anchor: RegionAnchor
  createdAt: string
  previewDataUrl?: string
  /** Transient read result; the saved locator remains available for repair. */
  previewUnavailable?: boolean
  selectedText?: string
  color?: AnnotationColor
  rects?: NormalizedRect[]
  externalSource?: 'zotero'
  externalKey?: string
  externalKind?: string
}

export interface ChatMessage {
  id: string
  readingContent?: string
  readingUpdatedAt?: string
  parentId?: string | null
  status?: 'pending' | 'complete' | 'failed' | 'cancelled'
  trace?: { inference?: import('./ai-inference').AIInferenceOptions; sourceId: string; page: number; evidence: string; annotation: string; noteUpdatedAt: string; transport?: string; imageCount: number; historyIds: string[] }
  role: 'user' | 'assistant'
  content: string
  createdAt: string
}

export interface RegionNote {
  id: string
  assetId: string
  revisions?: Array<{ title: string; annotation: string; tags: string[]; updatedAt: string }>
  title: string
  annotation: string
  tags: string[]
  conversation: ChatMessage[]
  createdAt: string
  updatedAt: string
}

export interface RegionRecord {
  asset: RegionAsset
  note: RegionNote
}

export interface TrashedRegionRecord {
  region: RegionRecord
  deletedAt: string
  purgeAfter: string
  /** Durable cleanup intent. Optional for older indexes; restoration is blocked
   * once permanent deletion may have removed the associated screenshot. */
  purgePending?: boolean
}

export function annotationKind(region: RegionRecord): AnnotationKind {
  return region.asset.kind ?? 'snapshot'
}
