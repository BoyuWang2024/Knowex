import { z } from 'zod'

export const saveAISettingsInputSchema = z.object({
  apiKey: z.string().max(512).optional(),
  baseUrl: z.url().refine((url) => url.startsWith('https://') || url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost'), {
    message: 'AI endpoint must use HTTPS unless it is localhost.'
  }),
  model: z.string().min(1).max(120)
})

export type SaveAISettingsInput = z.infer<typeof saveAISettingsInputSchema>

export const askAIInputSchema = z.object({
  regionId: z.string().min(1),
  question: z.string().min(1).max(20_000),
  annotationContext: z.string().max(20_000).optional(),
  includeRegionImage: z.boolean().optional(),
  imageDataUrls: z.array(z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(24_000_000)).max(10).optional(),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(100_000)
  })).max(40)
})

export type AskAIInput = z.infer<typeof askAIInputSchema>
