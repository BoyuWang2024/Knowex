import { z } from 'zod'
import { askAIInputSchema } from './ai'

const requestIdSchema = z.uuid()
const shortTextSchema = z.string().max(500)
const deltaTextSchema = z.string().max(64_000)
const finalOutputSchema = z.string().max(1_000_000)

export const agentStartInputSchema = askAIInputSchema.omit({ requestId: true }).extend({ requestId: requestIdSchema.optional() })

export type AgentStartInput = z.infer<typeof agentStartInputSchema>

export const agentStartResultSchema = z.object({
  requestId: requestIdSchema
})

export type AgentStartResult = z.infer<typeof agentStartResultSchema>

export const agentCancelInputSchema = z.object({
  requestId: requestIdSchema
})

export type AgentCancelInput = z.infer<typeof agentCancelInputSchema>

export const agentCancelResultSchema = z.object({
  cancelled: z.boolean()
})

export type AgentCancelResult = z.infer<typeof agentCancelResultSchema>

export const safeAgentUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  cacheReadTokens: z.number().int().nonnegative().optional(),
  cacheWriteTokens: z.number().int().nonnegative().optional()
})

export type SafeAgentUsage = z.infer<typeof safeAgentUsageSchema>

export const agentIPCEventSchema = z.object({
  requestId: requestIdSchema,
  event: z.discriminatedUnion('type', [
    z.object({ type: z.literal('text'), content: deltaTextSchema }),
    z.object({ type: z.literal('thinking'), content: deltaTextSchema }),
    z.object({ type: z.literal('tool-use'), tool: shortTextSchema, callId: shortTextSchema.optional(), summary: shortTextSchema.optional() }),
    z.object({ type: z.literal('tool-result'), tool: shortTextSchema, callId: shortTextSchema.optional(), output: shortTextSchema }),
    z.object({ type: z.literal('status'), status: shortTextSchema }),
    z.object({ type: z.literal('error'), error: shortTextSchema }),
    z.object({ type: z.literal('completed'), output: finalOutputSchema, usage: safeAgentUsageSchema.optional() }),
    z.object({ type: z.literal('cancelled') }),
    z.object({ type: z.literal('failed'), error: shortTextSchema })
  ])
})

export type AgentIPCEvent = z.infer<typeof agentIPCEventSchema>
