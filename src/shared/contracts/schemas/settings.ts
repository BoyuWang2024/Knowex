/** Preference IPC validation; additive appearance remains optional for older callers. */
import { z } from 'zod'
import { APPEARANCE_FONTS, appearanceColorIssue } from '../../domain/appearance'

export const appearanceSettingsSchema = z.object({
  theme: z.enum(['light', 'dark']).optional(),
  readingMode: z.enum(['auto', 'custom']).optional(),
  interfaceFont: z.enum(APPEARANCE_FONTS),
  readingFont: z.enum(APPEARANCE_FONTS),
  // Syntax and contrast both live in appearanceColorIssue, shared with the UI.
  accentColor: z.string(),
  readingColor: z.string(),
  readingBackground: z.string()
}).refine((value) => !appearanceColorIssue(value), 'Appearance colors require at least 4.5:1 contrast')

export const languageSchema = z.enum(['zh-CN', 'en-US'])

export const saveAppSettingsInputSchema = z.object({
  captureShortcut: z.string().trim().min(1).max(64),
  cleanupTempOnExit: z.boolean(),
  zoteroAutoSync: z.boolean(),
  confirmAnnotationDelete: z.boolean(),
  appearance: appearanceSettingsSchema.optional()
})

export type SaveAppSettingsInput = z.infer<typeof saveAppSettingsInputSchema>
