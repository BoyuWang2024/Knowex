import { z } from 'zod'
import { languageSchema } from './settings'

export const getUserGuideInputSchema = z.object({
  language: languageSchema
})

export type GetUserGuideInput = z.infer<typeof getUserGuideInputSchema>
