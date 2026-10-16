/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
export type MemoryLayer = 'profile' | 'workspace' | 'research'
export type MemoryKind = 'event' | 'preference' | 'commitment' | 'belief' | 'fact'
export type MemoryVisibility = 'private' | 'source'
export type MemoryState = 'active' | 'superseded' | 'forgotten'
export type MemoryEvidenceLevel = 'user_assertion' | 'direct_quote' | 'grounded_synthesis' | 'inference'
export type MemoryNotability = 'high' | 'medium' | 'low'
export type MemoryProvenanceType = 'manual' | 'manual_correction' | 'user_message' | 'annotation' | 'ai_grounded_answer' | 'automatic_extraction' | 'import'
export type MemoryChangeType = 'remembered' | 'corrected' | 'notability_updated' | 'forgotten' | 'purged' | 'settings_updated'
export type MemoryJobState = 'queued' | 'running' | 'succeeded' | 'failed' | 'paused' | 'cancelled' | 'blocked' | 'dead'
export type MemoryActivityKind = 'settings' | 'mutation' | 'extraction' | 'recovery'
export type MemoryStatus = 'disabled' | 'ready' | 'degraded' | 'unavailable'
export const MEMORY_EXTRACTION_SIGNAL_KINDS = ['annotation', 'saved_conversation', 'zotero_import'] as const
export type MemoryExtractionSignalKind = typeof MEMORY_EXTRACTION_SIGNAL_KINDS[number]
export type MemoryBackfillState = 'idle' | 'previewed' | 'running' | 'paused' | 'cancelled' | 'completed'

export interface MemoryProvenance {
  type: MemoryProvenanceType
  sourceId: string
  documentId?: string
  regionId?: string
  pageOrSlide?: number
  messageId?: string
  evidenceSha256: string
  /** Normalized claim hashes rejected by manual corrections. Optional for v1
   * files; scoped to this fact's original evidence, never used as global bans. */
  supersededClaimHashes?: string[]
}

export interface MemoryFact {
  id: string
  layer: MemoryLayer
  sourceId: string
  documentId?: string
  claim: string
  kind: MemoryKind
  slotKey?: string
  entitySlugs: string[]
  confidence: number
  notability: MemoryNotability
  visibility: MemoryVisibility
  state: MemoryState
  stateReason?: string
  evidenceLevel: MemoryEvidenceLevel
  validFrom?: string
  validUntil?: string
  provenance: MemoryProvenance
  supersededBy?: string
  createdAt: string
  context?: string
}

export interface MemoryBackgroundExtractionSettings {
  enabled: boolean
  paused: boolean
  annotations: boolean
  savedConversations: boolean
  zoteroImports: boolean
}

export interface MemorySettings {
  enabled: boolean
  injectIntoAI: boolean
  extractionConnectionId?: string
  extractionInference?: Omit<import('./ai-inference').AIInferenceOptions, 'connectionId'>
  backgroundExtraction: MemoryBackgroundExtractionSettings
  defaultTokenBudget: number
  maxTokenBudget: number
}

/** Provider validation is required only for runnable extraction. Source choices
 * are retained while disabled/paused so users can always turn extraction off. */
export function requiresMemoryExtractionConnection(settings: MemorySettings): boolean {
  return settings.enabled && settings.backgroundExtraction.enabled && !settings.backgroundExtraction.paused
}

export interface RememberMemoryInput {
  layer: MemoryLayer
  claim: string
  kind: MemoryKind
  slotKey?: string
  entitySlugs?: string[]
  confidence?: number
  notability?: MemoryNotability
  visibility?: MemoryVisibility
  evidenceLevel?: MemoryEvidenceLevel
  documentId?: string
  regionId?: string
  context?: string
  validFrom?: string
  provenance?: {
    type: MemoryProvenanceType
    evidenceSha256: string
  }
}

export interface CorrectMemoryInput {
  factId: string
  claim: string
  reason: string
}

export interface UpdateMemoryNotabilityInput {
  factId: string
  notability: MemoryNotability
}

export interface ForgetMemoryInput {
  factId: string
  reason: string
}

export interface PurgeMemoryInput {
  factId: string
  confirm: true
}

export interface GetMemoryFactInput {
  factId: string
}

export interface MemoryMutationResult {
  fact?: MemoryFact
  factId: string
  status: 'committed' | 'pending_reconcile'
  /** No new fact was added because canonical data already covered this input. */
  deduplicated?: boolean
}

export interface MemoryStatusResult {
  status: MemoryStatus
  enabled: boolean
  degradedReason?: string
}

export interface MemoryTraceItem {
  factId: string
  label: string
  sourceId: string
  documentId?: string
}

export interface MemoryUseTrace {
  status: 'used' | 'not_used' | 'degraded'
  items: MemoryTraceItem[]
  degradedReason?: string
}

export interface MemoryRendererState {
  settings: MemorySettings
  status: MemoryStatusResult
  activitySummary: Partial<Record<MemoryJobState, number>>
  loading: boolean
  unavailableReason?: string
}

export interface MemoryRecallInput {
  query: string
  sourceIds?: string[]
  limit?: number
  tokenBudget?: number
}

export interface MemoryRecallItem {
  fact: MemoryFact
  marker: string
  score: number
}

export interface MemoryRecallResult {
  searchMode: 'keyword' | 'markdown_fallback'
  items: MemoryRecallItem[]
  packedText: string
  estimatedTokens: number
}

export interface MemoryEntityInput {
  query: string
  sourceIds?: string[]
}

export interface MemoryEntityResult {
  entities: Array<{
    slug: string
    displayName: string
    factIds: string[]
  }>
}

export interface MemoryJobSummary {
  id: string
  state: MemoryJobState
  sourceId: string
  reasonCode?: string
  attempts: number
  updatedAt: string
}

export interface MemoryJobRecord extends MemoryJobSummary {
  batchId?: string
  kind: MemoryExtractionSignalKind
  documentId: string
  regionId: string
  contentHash: string
  promptVersion: string
  idempotencyKey: string
  lockedAt?: string
}

export interface MemoryActivityItem {
  id: string
  kind: MemoryActivityKind
  reasonCode: string
  createdAt: string
  metadata: Record<string, string | number | boolean>
}

export interface MemorySynthesizeInput {
  question: string
  sourceIds?: string[]
  // Retained for older callers; a read-only summary does not need a destination.
  destinationDocumentId?: string
  providerConnectionId?: string
  language?: 'zh-CN' | 'en-US'
}

/** Renderer navigation uses logical IDs only; canonical paths stay in main. */
export interface MemorySourceLocator {
  factId: string
  sourceId: string
  layer: MemoryLayer
  documentId?: string
  regionId?: string
  pageOrSlide?: number
}

export interface MemorySynthesizeResult {
  answer: string
  citations: MemoryTraceItem[]
  contradictions: string[]
  gaps: string[]
  generatedBySynthesis: true
  saved: false
}

export interface MemoryBackfillPreviewInput {
  sourceKinds?: MemoryExtractionSignalKind[]
  limit?: number
}

export interface MemoryBackfillStartInput extends MemoryBackfillPreviewInput {
  previewId: string
}

export interface MemoryBackfillPreviewItem {
  documentId: string
  regionId: string
  kind: MemoryExtractionSignalKind
  reasonCode: string
  eligible: boolean
}

export interface MemoryBackfillPreview {
  id: string
  state: MemoryBackfillState
  counts: Record<string, number>
  items: MemoryBackfillPreviewItem[]
}

export interface MemoryBackfillRun {
  id: string
  state: MemoryBackfillState
  queued: number
  skipped: number
  counts?: Partial<Record<MemoryJobState, number>>
}

export interface MemoryDiagnosticsReport {
  status: MemoryStatusResult
  settings: Pick<MemorySettings, 'enabled' | 'injectIntoAI' | 'defaultTokenBudget' | 'maxTokenBudget'> & {
    backgroundExtraction: MemoryBackgroundExtractionSettings
    extractionConnectionSelected: boolean
  }
  activitySummary: Partial<Record<MemoryJobState, number>>
  warnings: Array<{ code: string; reasonCode: string; count: number }>
  versions: { memorySchema: number; app: string }
  redacted: true
}

export interface MemoryRebuildResult {
  status: 'completed' | 'failed'
  reason: string
  projectedFiles: number
  diagnostics: Array<{ code: string; message: string; sourceId?: string; filePath?: string }>
}

export interface MemorySignal {
  id: string
  kind: MemoryExtractionSignalKind
  documentId: string
  regionId: string
  contentHash: string
  reasonCode: string
  createdAt: string
}

export const MEMORY_LIMITS = {
  claimMax: 1000,
  contextMax: 500,
  slotKeyMax: 160,
  stateReasonMax: 200,
  entitySlugMaxCount: 8,
  automaticCandidateMaxCount: 10,
  defaultMemoryTokenBudget: 2000,
  maxMemoryTokenBudget: 4000
} as const

export const DEFAULT_MEMORY_SETTINGS: MemorySettings = {
  enabled: false,
  injectIntoAI: false,
  backgroundExtraction: {
    enabled: false,
    paused: true,
    annotations: false,
    savedConversations: false,
    zoteroImports: false
  },
  defaultTokenBudget: MEMORY_LIMITS.defaultMemoryTokenBudget,
  maxTokenBudget: MEMORY_LIMITS.maxMemoryTokenBudget
}

const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const memoryFactIdPattern = new RegExp(`^mem_${uuidPattern}$`, 'i')
const workspaceIdPattern = new RegExp(`^ws_${uuidPattern}$`, 'i')
const brainIdPattern = new RegExp(`^brain_${uuidPattern}$`, 'i')

export function isMemoryFactId(value: string): boolean {
  return memoryFactIdPattern.test(value)
}

export function isWorkspaceId(value: string): boolean {
  return workspaceIdPattern.test(value)
}

export function isBrainId(value: string): boolean {
  return brainIdPattern.test(value)
}
