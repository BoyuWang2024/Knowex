/** Video domain entities shared by main, preload, and future renderer UI without importing Electron or React. */
import type { MemoryUseTrace } from './memory'
import type { ChatMessage, NormalizedRect } from './annotation'

export type SourceMode = 'document' | 'video'
export type VideoPlatform = 'youtube' | 'bilibili' | 'local'
export type VideoKnowledgeStatus = 'unresolved' | 'partially-understood' | 'resolved' | 'dismissed'
export type CaptureLifecycleState = 'ready' | 'capturing' | 'cancelled' | 'failed' | 'released'

export interface NormalizedYouTubeUrl {
  platform: 'youtube'
  videoId: string
  originalUrl: string
  canonicalUrl: string
  embedUrl: string
  playlistId?: string
  playlistIndex?: number
  startTimeSeconds: number
}

export interface VideoRecord {
  /** Only populated by the main-process file picker; never accepted as an IPC path. */
  localPath?: string
  conversation?: ChatMessage[]
  id: string
  platform: VideoPlatform
  videoId: string
  title?: string
  sourceUrl: string
  canonicalUrl: string
  playlistId?: string
  playlistIndex?: number
  lastPositionSeconds: number
  roi?: NormalizedRect
  createdAt: string
  openedAt: string
}

export interface TranscriptSegment {
  videoId: string
  startTimeSeconds: number
  endTimeSeconds: number
  text: string
  source?: string
}

export interface CapturedFrame {
  /** A captured frame is tied to its capture time, even if playback continues. */
  timestampSeconds?: number
  id: string
  width: number
  height: number
  mimeType: 'image/png'
  dataUrl: string
  source: 'video-frame'
  lifecycle: CaptureLifecycleState
  capturedAt: string
  roi?: NormalizedRect
}

export interface VideoContextSnapshot {
  platform: VideoPlatform
  videoId: string
  title?: string
  url: string
  canonicalUrl: string
  timestampSeconds: number
  transcriptText?: string
  ocrText?: string
  formulaLatex?: string
  roi?: NormalizedRect
  imageAssetPath?: string
}

export interface VideoKnowledgeItem {
  id: string
  videoId: string
  timestampSeconds: number
  question?: string
  answer?: string
  userUnderstanding?: string
  transcript?: string
  ocrText?: string
  recognizedLanguage?: string
  formulaLatex?: string
  imageAssetPath?: string
  roi?: NormalizedRect
  status: VideoKnowledgeStatus
  important: boolean
  createdAt: string
  updatedAt: string
}

export interface AskVideoResult {
  /** Answer/evidence committed, but the Markdown projection needs a retry. */
  noteSyncWarning?: string
  answer: string
  item: VideoKnowledgeItem
  memoryTrace?: MemoryUseTrace
}
