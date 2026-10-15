/** Folder actions use registered root IDs and bounded relative locations only. */
import { z } from 'zod'
export const localFolderIdSchema = z.string().regex(/^folder-[a-f0-9]{24}$/)
export const localFolderLocationSchema = z.object({ folderId: localFolderIdSchema, relativePath: z.string().max(2000).refine(value => !/[\0:]/.test(value) && !/^[\\/]/.test(value) && !value.split(/[\\/]/).includes('..'), 'Use a relative path inside the selected folder.') }).strict()
export type LocalFolderLocationInput = z.infer<typeof localFolderLocationSchema>
