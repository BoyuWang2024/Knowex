/** Annotation IPC keeps optional provenance and branch links while accepting pre-redesign messages. */
import { z } from 'zod'
import { aiInferenceOptionsSchema } from './inference'
import type { AnnotationColor } from '../../domain/models'

export const normalizedRectSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().positive().max(1),
  height: z.number().positive().max(1)
})

export const createRegionInputSchema = z.object({
  documentId: z.string().min(1),
  pageOrSlide: z.number().int().positive(),
  rect: normalizedRectSchema,
  zoomAtCapture: z.number().positive(),
  pngDataUrl: z.string().startsWith('data:image/png;base64,')
})

export type CreateRegionInput = z.infer<typeof createRegionInputSchema>

export const createMarkupInputSchema = z.object({
  kind: z.enum(['highlight', 'underline', 'note']),
  documentId: z.string().min(1),
  pageOrSlide: z.number().int().positive(),
  rect: normalizedRectSchema,
  rects: z.array(normalizedRectSchema).max(100).optional(),
  zoomAtCapture: z.number().positive(),
  selectedText: z.string().max(50_000).optional(),
  color: z.enum(['yellow', 'red', 'green', 'blue', 'purple', 'magenta', 'orange', 'gray']) satisfies z.ZodType<AnnotationColor>
})

export type CreateMarkupInput = z.infer<typeof createMarkupInputSchema>

/** Shared persisted turn format for document and video conversations. */
export const chatMessageSchema = z.object({
  id: z.string().min(1),
  readingContent: z.string().max(100_000).optional(),
  readingUpdatedAt: z.string().optional(),
  parentId: z.string().min(1).nullable().optional(),
  status: z.enum(['pending', 'complete', 'failed', 'cancelled']).optional(),
  trace: z.object({ inference: aiInferenceOptionsSchema.optional(), sourceId: z.string().max(300), page: z.number().int().positive(), evidence: z.string().max(50000), annotation: z.string().max(20000), noteUpdatedAt: z.string(), transport: z.string().max(200).optional(), imageCount: z.number().int().min(0).max(11), historyIds: z.array(z.string()).max(1000) }).optional(),
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(100_000),
  createdAt: z.string().min(1)
})

export const updateRegionInputSchema = z.object({
  regionId: z.string().min(1),
  title: z.string().max(200),
  annotation: z.string().max(20_000),
  tags: z.array(z.string().min(1).max(64)).max(32),
  color: z.enum(['yellow', 'red', 'green', 'blue', 'purple', 'magenta', 'orange', 'gray']).optional(),
  conversation: z.array(chatMessageSchema).max(1000)
})

export type UpdateRegionInput = z.infer<typeof updateRegionInputSchema>
