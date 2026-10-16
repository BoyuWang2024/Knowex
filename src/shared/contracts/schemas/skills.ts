/** Skills IPC accepts IDs and bounded task material; local paths come only from native pickers. */
import { z } from 'zod'
import { aiInferenceOptionsSchema } from './inference'
export const skillIdSchema = z.string().regex(/^(builtin|user):[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80)
export const skillImportSchema = z.discriminatedUnion('kind', [z.object({ kind: z.enum(['folder', 'zip']) }).strict(), z.object({ kind: z.literal('github'), url: z.string().url().max(500) }).strict()])
export const skillInstallSchema = z.object({ token: z.string().uuid(), names: z.array(z.string().max(64)).min(1).max(200) }).strict()
export const skillEnabledSchema = z.object({ id: skillIdSchema, enabled: z.boolean() }).strict()
export const skillRunSchema = z.object({ skillId: skillIdSchema, requestId: z.string().uuid(), question: z.string().trim().min(1).max(5000), material: z.string().max(60000), searchToken: z.string().uuid().optional(), inference: aiInferenceOptionsSchema.optional() }).strict()
export const skillSaveSchema = z.object({ runId: z.string().uuid(), content: z.string().trim().min(1).max(100000) }).strict()
export const skillSearchSchema = z.object({ query: z.string().trim().min(2).max(300) }).strict()
export type SkillRunInput = z.infer<typeof skillRunSchema>
export type SkillImportInput = z.infer<typeof skillImportSchema>
