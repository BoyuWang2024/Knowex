/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { z } from 'zod'
import { aiInferenceOptionsSchema } from './inference'
import { DEFAULT_MEMORY_SETTINGS, MEMORY_EXTRACTION_SIGNAL_KINDS, MEMORY_LIMITS } from '../../domain/memory'

const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const sourceIdPattern = new RegExp(`^(brain|ws)_${uuidPattern}$`, 'i')

export const memoryFactIdSchema = z.string().regex(new RegExp(`^mem_${uuidPattern}$`, 'i'))
export const memorySourceIdSchema = z.string().regex(sourceIdPattern)
export const memoryDocumentIdSchema = z.string().trim().min(1).max(160)
export const memoryRegionIdSchema = z.string().trim().min(1).max(160)
export const memoryIsoDateSchema = z.iso.datetime({ offset: true })
export const memoryEvidenceSha256Schema = z.string().regex(/^[a-f0-9]{64}$/i)
export const memoryEntitySlugSchema = z.string().trim().min(1).max(80).regex(/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u)

export const memoryLayerSchema = z.enum(['profile', 'workspace', 'research'])
export const memoryKindSchema = z.enum(['event', 'preference', 'commitment', 'belief', 'fact'])
export const memoryVisibilitySchema = z.enum(['private', 'source'])
export const memoryStateSchema = z.enum(['active', 'superseded', 'forgotten'])
export const memoryEvidenceLevelSchema = z.enum(['user_assertion', 'direct_quote', 'grounded_synthesis', 'inference'])
export const memoryNotabilitySchema = z.enum(['high', 'medium', 'low'])
export const memoryProvenanceTypeSchema = z.enum(['manual', 'manual_correction', 'user_message', 'annotation', 'ai_grounded_answer', 'automatic_extraction', 'import'])

export const memoryProvenanceSchema = z.object({
  type: memoryProvenanceTypeSchema,
  sourceId: memorySourceIdSchema,
  documentId: memoryDocumentIdSchema.optional(),
  regionId: memoryRegionIdSchema.optional(),
  pageOrSlide: z.number().int().min(1).max(100_000).optional(),
  messageId: z.string().trim().min(1).max(160).optional(),
  evidenceSha256: memoryEvidenceSha256Schema,
  supersededClaimHashes: z.array(memoryEvidenceSha256Schema).optional()
}).strict()

export const memoryFactSchema = z.object({
  id: memoryFactIdSchema,
  layer: memoryLayerSchema,
  sourceId: memorySourceIdSchema,
  documentId: memoryDocumentIdSchema.optional(),
  claim: z.string().trim().min(1).max(MEMORY_LIMITS.claimMax),
  kind: memoryKindSchema,
  slotKey: z.string().trim().min(1).max(MEMORY_LIMITS.slotKeyMax).optional(),
  entitySlugs: z.array(memoryEntitySlugSchema).max(MEMORY_LIMITS.entitySlugMaxCount),
  confidence: z.number().min(0).max(1),
  notability: memoryNotabilitySchema,
  visibility: memoryVisibilitySchema,
  state: memoryStateSchema,
  stateReason: z.string().trim().min(1).max(MEMORY_LIMITS.stateReasonMax).optional(),
  evidenceLevel: memoryEvidenceLevelSchema,
  validFrom: memoryIsoDateSchema.optional(),
  validUntil: memoryIsoDateSchema.optional(),
  provenance: memoryProvenanceSchema,
  supersededBy: memoryFactIdSchema.optional(),
  createdAt: memoryIsoDateSchema,
  context: z.string().trim().min(1).max(MEMORY_LIMITS.contextMax).optional()
}).strict()

export const memoryBackgroundExtractionSettingsSchema = z.object({
  enabled: z.boolean().default(DEFAULT_MEMORY_SETTINGS.backgroundExtraction.enabled),
  paused: z.boolean().default(DEFAULT_MEMORY_SETTINGS.backgroundExtraction.paused),
  annotations: z.boolean().default(DEFAULT_MEMORY_SETTINGS.backgroundExtraction.annotations),
  savedConversations: z.boolean().default(DEFAULT_MEMORY_SETTINGS.backgroundExtraction.savedConversations),
  zoteroImports: z.boolean().default(DEFAULT_MEMORY_SETTINGS.backgroundExtraction.zoteroImports)
}).strict()

export const memorySettingsSchema = z.object({
  enabled: z.boolean().default(DEFAULT_MEMORY_SETTINGS.enabled),
  injectIntoAI: z.boolean().default(DEFAULT_MEMORY_SETTINGS.injectIntoAI),
  extractionConnectionId: z.string().trim().min(1).max(120).optional(),
  extractionInference: aiInferenceOptionsSchema.omit({ connectionId: true }).optional(),
  backgroundExtraction: memoryBackgroundExtractionSettingsSchema.default(DEFAULT_MEMORY_SETTINGS.backgroundExtraction),
  defaultTokenBudget: z.number().int().min(1).max(MEMORY_LIMITS.maxMemoryTokenBudget).default(DEFAULT_MEMORY_SETTINGS.defaultTokenBudget),
  maxTokenBudget: z.number().int().min(MEMORY_LIMITS.defaultMemoryTokenBudget).max(MEMORY_LIMITS.maxMemoryTokenBudget).default(DEFAULT_MEMORY_SETTINGS.maxTokenBudget)
}).strict()

const memoryInputProvenanceSchema = z.object({
  type: memoryProvenanceTypeSchema,
  evidenceSha256: memoryEvidenceSha256Schema
}).strict()

export const rememberMemoryInputSchema = z.object({
  layer: memoryLayerSchema,
  claim: z.string().trim().min(1).max(MEMORY_LIMITS.claimMax),
  kind: memoryKindSchema,
  slotKey: z.string().trim().min(1).max(MEMORY_LIMITS.slotKeyMax).optional(),
  entitySlugs: z.array(memoryEntitySlugSchema).max(MEMORY_LIMITS.entitySlugMaxCount).optional(),
  confidence: z.number().min(0).max(1).optional(),
  notability: memoryNotabilitySchema.optional(),
  visibility: memoryVisibilitySchema.optional(),
  evidenceLevel: memoryEvidenceLevelSchema.optional(),
  documentId: memoryDocumentIdSchema.optional(),
  regionId: memoryRegionIdSchema.optional(),
  context: z.string().trim().min(1).max(MEMORY_LIMITS.contextMax).optional(),
  validFrom: memoryIsoDateSchema.optional(),
  provenance: memoryInputProvenanceSchema.optional()
}).strict()

export const getMemoryFactInputSchema = z.object({
  factId: memoryFactIdSchema
}).strict()

export const correctMemoryInputSchema = z.object({
  factId: memoryFactIdSchema,
  claim: z.string().trim().min(1).max(MEMORY_LIMITS.claimMax),
  reason: z.string().trim().min(1).max(MEMORY_LIMITS.stateReasonMax)
}).strict()

export const updateMemoryNotabilityInputSchema = z.object({
  factId: memoryFactIdSchema,
  notability: memoryNotabilitySchema
}).strict()

export const forgetMemoryInputSchema = z.object({
  factId: memoryFactIdSchema,
  reason: z.string().trim().min(1).max(MEMORY_LIMITS.stateReasonMax)
}).strict()

export const purgeMemoryInputSchema = z.object({
  factId: memoryFactIdSchema,
  confirm: z.literal(true)
}).strict()

export const recallMemoryInputSchema = z.object({
  query: z.string().trim().min(1).max(20_000),
  sourceIds: z.array(memorySourceIdSchema).max(20).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  tokenBudget: z.number().int().min(1).max(MEMORY_LIMITS.maxMemoryTokenBudget).optional()
}).strict()

export const entityMemoryInputSchema = z.object({
  query: z.string().trim().min(1).max(500),
  sourceIds: z.array(memorySourceIdSchema).max(20).optional()
}).strict()

export const rebuildMemoryIndexInputSchema = z.object({
  reason: z.string().trim().min(1).max(80).optional()
}).strict().optional()

export const retryMemoryActivityInputSchema = z.object({
  jobId: z.string().trim().min(1).max(160)
}).strict()

export const synthesizeMemoryInputSchema = z.object({
  question: z.string().trim().min(1).max(20_000),
  sourceIds: z.array(memorySourceIdSchema).max(20).optional(),
  destinationDocumentId: memoryDocumentIdSchema.optional(),
  language: z.enum(['zh-CN', 'en-US']).optional(),
  providerConnectionId: z.string().trim().min(1).max(120).optional()
}).strict()

export const memoryExtractionSignalKindSchema = z.enum(MEMORY_EXTRACTION_SIGNAL_KINDS)

export const previewMemoryBackfillInputSchema = z.object({
  sourceKinds: z.array(memoryExtractionSignalKindSchema).max(3).optional(),
  limit: z.number().int().min(1).max(500).optional()
}).strict().optional()

export const startMemoryBackfillInputSchema = z.object({
  previewId: z.string().trim().min(1).max(160),
  sourceKinds: z.array(memoryExtractionSignalKindSchema).max(3).optional(),
  limit: z.number().int().min(1).max(500).optional()
}).strict()

export const controlMemoryBackfillInputSchema = z.object({ runId: z.string().trim().min(1).max(160) }).strict()

export const memoryMutationResultSchema = z.object({
  fact: memoryFactSchema.optional(),
  factId: memoryFactIdSchema,
  status: z.enum(['committed', 'pending_reconcile'])
}).strict()

export const memoryStatusResultSchema = z.object({
  status: z.enum(['disabled', 'ready', 'degraded', 'unavailable']),
  enabled: z.boolean(),
  degradedReason: z.string().trim().min(1).max(200).optional()
}).strict()

export const memoryTraceItemSchema = z.object({
  factId: memoryFactIdSchema,
  label: z.string().trim().min(1).max(120),
  sourceId: memorySourceIdSchema,
  documentId: memoryDocumentIdSchema.optional()
}).strict()

export const memoryUseTraceSchema = z.object({
  status: z.enum(['used', 'not_used', 'degraded']),
  items: z.array(memoryTraceItemSchema).max(100),
  degradedReason: z.string().trim().min(1).max(200).optional()
}).strict()

export const memoryJobSummarySchema = z.object({
  id: z.string().trim().min(1).max(160),
  state: z.enum(['queued', 'running', 'succeeded', 'failed', 'paused', 'cancelled', 'blocked', 'dead']),
  sourceId: memorySourceIdSchema,
  reasonCode: z.string().trim().min(1).max(80).optional(),
  attempts: z.number().int().min(0).max(100),
  updatedAt: memoryIsoDateSchema
}).strict()

export const memoryActivityItemSchema = z.object({
  id: z.string().trim().min(1).max(160),
  kind: z.enum(['settings', 'mutation', 'extraction', 'recovery']),
  reasonCode: z.string().trim().min(1).max(80),
  createdAt: memoryIsoDateSchema,
  metadata: z.record(z.string(), z.union([z.string().max(200), z.number(), z.boolean()]))
}).strict()

export type RememberMemoryInput = z.infer<typeof rememberMemoryInputSchema>
export type CorrectMemoryInput = z.infer<typeof correctMemoryInputSchema>
export type UpdateMemoryNotabilityInput = z.infer<typeof updateMemoryNotabilityInputSchema>
export type ForgetMemoryInput = z.infer<typeof forgetMemoryInputSchema>
export type PurgeMemoryInput = z.infer<typeof purgeMemoryInputSchema>
export type GetMemoryFactInput = z.infer<typeof getMemoryFactInputSchema>
export type RecallMemoryInput = z.infer<typeof recallMemoryInputSchema>
export type EntityMemoryInput = z.infer<typeof entityMemoryInputSchema>
export type RebuildMemoryIndexInput = z.infer<typeof rebuildMemoryIndexInputSchema>
export type RetryMemoryActivityInput = z.infer<typeof retryMemoryActivityInputSchema>
export type SynthesizeMemoryInput = z.infer<typeof synthesizeMemoryInputSchema>
export type PreviewMemoryBackfillInput = z.infer<typeof previewMemoryBackfillInputSchema>
export type StartMemoryBackfillInput = z.infer<typeof startMemoryBackfillInputSchema>
