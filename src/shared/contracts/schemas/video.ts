/** Video IPC schemas keep renderer input bounded before main-process capture, storage, or AI calls run. */
import { z } from 'zod'
import { normalizedRectSchema, chatMessageSchema } from './annotation'
import { aiInferenceOptionsSchema } from './inference'

// Stable ids also become note/asset path components, so separators are forbidden.
export const videoIdSchema = z.string().trim().min(11).max(64).regex(/^[A-Za-z0-9_-]+$/)

export const openVideoInputSchema = z.object({
  url: z.string().trim().min(1).max(2048),
  title: z.string().trim().max(200).optional()
})

export type OpenVideoInput = z.infer<typeof openVideoInputSchema>

export const updateVideoPositionInputSchema = z.object({
  videoId: videoIdSchema,
  lastPositionSeconds: z.number().min(0).max(24 * 60 * 60),
  roi: normalizedRectSchema.optional(),
  clearRoi: z.boolean().optional()
})

export type UpdateVideoPositionInput = z.infer<typeof updateVideoPositionInputSchema>

export const importTranscriptInputSchema = z.object({
  videoId: videoIdSchema,
  segments: z.array(z.object({
    videoId: videoIdSchema.optional(),
    startTimeSeconds: z.number().min(0).max(24 * 60 * 60),
    endTimeSeconds: z.number().min(0).max(24 * 60 * 60),
    text: z.string().trim().min(1).max(10_000),
    source: z.string().trim().max(500).optional()
  })).max(20_000)
})

export type ImportTranscriptInput = z.infer<typeof importTranscriptInputSchema>

export const videoCaptureBoundsSchema = z.object({
  x: z.number().min(0).max(100_000),
  y: z.number().min(0).max(100_000),
  width: z.number().min(20).max(20_000),
  height: z.number().min(20).max(20_000)
})

export const captureVideoFrameInputSchema = z.object({
  videoId: videoIdSchema,
  bounds: videoCaptureBoundsSchema,
  roi: normalizedRectSchema.optional(),
  timeoutMs: z.number().int().min(250).max(10_000).optional()
})

export type CaptureVideoFrameInput = z.infer<typeof captureVideoFrameInputSchema>

export const askVideoInputSchema = z.object({
  inference: aiInferenceOptionsSchema.optional(),
  requestId: z.string().trim().min(1).max(120).optional(),
  videoId: videoIdSchema,
  question: z.string().trim().min(1).max(20_000),
  timestampSeconds: z.number().min(0).max(24 * 60 * 60),
  transcriptText: z.string().max(40_000).optional(),
  ocrText: z.string().max(40_000).optional(),
  includeImage: z.boolean().optional(),
  imageDataUrl: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(24_000_000).optional(),
  roi: normalizedRectSchema.optional(),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(100_000)
  })).max(40)
})

export type AskVideoInput = z.infer<typeof askVideoInputSchema>

export const videoAgentAskInputSchema = askVideoInputSchema.extend({ requestId: z.uuid().optional() })

export type VideoAgentAskInput = z.infer<typeof videoAgentAskInputSchema>

export const completeVideoAgentAskInputSchema = z.object({
  requestId: z.uuid(),
  answer: z.string().max(1_000_000)
})

export type CompleteVideoAgentAskInput = z.infer<typeof completeVideoAgentAskInputSchema>

export const updateVideoKnowledgeInputSchema = z.object({
  id: z.string().trim().min(1).max(120),
  userUnderstanding: z.string().max(50_000).optional(),
  status: z.enum(['unresolved', 'partially-understood', 'resolved', 'dismissed']).optional(),
  important: z.boolean().optional()
})

export type UpdateVideoKnowledgeInput = z.infer<typeof updateVideoKnowledgeInputSchema>

/** Append-only turn log; importing old videos does not require conversation data. */
export const saveVideoConversationInputSchema = z.object({ videoId: videoIdSchema, conversation: z.array(chatMessageSchema).max(1000) })
export type SaveVideoConversationInput = z.infer<typeof saveVideoConversationInputSchema>
