/** Validates a toolbar popup request at the trusted main-process boundary. */
import { z } from 'zod'

export const openMenuInputSchema = z.object({
  group: z.enum(['file', 'window', 'tools', 'help']),
  x: z.number().int().min(0).max(100_000),
  y: z.number().int().min(0).max(100_000)
}).strict()
