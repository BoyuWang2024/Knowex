/** Additive request configuration, shared by chat, OCR, video, Memory and Skills.
 * It never accepts credentials, URLs, executable paths or arbitrary CLI flags. */
import { z } from 'zod'
import { AI_REASONING_EFFORTS } from '../../domain/ai-inference'

export const reasoningEffortSchema = z.enum(AI_REASONING_EFFORTS)
export const aiInferenceOptionsSchema = z.object({
  connectionId: z.string().trim().min(1).max(120).optional(),
  model: z.string().trim().min(1).max(160).refine(value => !/[\u0000-\u001f\u007f]/.test(value), 'Model must be a single ID.').optional(),
  reasoningEffort: reasoningEffortSchema.optional()
}).strict()
