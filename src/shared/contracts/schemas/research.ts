/** Bounded AI-assisted research inputs; callers select saved connections only. */
import { z } from 'zod'
import { aiInferenceOptionsSchema } from './inference'
export const researchSearchInputSchema = z.object({
  requestId: z.string().trim().min(1).max(120),
  query: z.string().trim().min(2).max(2000),
  context: z.string().max(6000).optional(),
  inference: aiInferenceOptionsSchema.optional(),
  numResults: z.number().int().min(1).max(10).default(8),
  fromYear: z.number().int().min(1900).max(3000).optional(),
  toYear: z.number().int().min(1900).max(3000).optional()
}).strict().refine(value => !value.fromYear || !value.toYear || value.fromYear <= value.toYear, 'Invalid publication year range / 发表年份范围无效')
export type ResearchSearchInput = z.infer<typeof researchSearchInputSchema>
