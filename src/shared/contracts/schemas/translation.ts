/** Ephemeral translation contract. No document/note ids or persisted records are accepted. */
import { z } from 'zod'
import { aiInferenceOptionsSchema } from './inference'

export const translationLanguages = { 'zh-CN': '中文', en: 'English', ja: '日本語', ko: '한국어', de: 'Deutsch', fr: 'Français', es: 'Español', ru: 'Русский', hi: 'हिन्दी' } as const
export const translateSelectionInputSchema = z.object({
  inference: aiInferenceOptionsSchema.optional(),
  requestId: z.string().trim().min(1).max(120),
  targetLanguage: z.enum(['zh-CN', 'en', 'ja', 'ko', 'de', 'fr', 'es', 'ru', 'hi']),
  text: z.string().trim().min(1).max(20_000).optional(),
  imageDataUrl: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(24_000_000).optional()
}).strict().refine(value => Boolean(value.text) !== Boolean(value.imageDataUrl), 'Provide either selected text or one image.')
export type TranslateSelectionInput = z.infer<typeof translateSelectionInputSchema>
