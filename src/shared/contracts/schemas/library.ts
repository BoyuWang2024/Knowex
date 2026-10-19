/** Library IPC and additive workspace collection format. Folders contain document
 * references only: deleting a folder must never delete source files or annotations. */
import { z } from 'zod'

export const libraryFolderSchema = z.object({
  id: z.string().min(1), name: z.string().trim().min(1).max(80), documentIds: z.array(z.string().min(1))
})
export type { LibraryFolder, LibraryMutation } from '../../domain/library'
export const libraryMutationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('create'), name: libraryFolderSchema.shape.name }).strict(),
  z.object({ type: z.literal('rename'), id: z.string().min(1), name: libraryFolderSchema.shape.name }).strict(),
  z.object({ type: z.literal('delete'), id: z.string().min(1) }).strict(),
  z.object({ type: z.literal('membership'), id: z.string().min(1), documentId: z.string().min(1), included: z.boolean() }).strict()
])

