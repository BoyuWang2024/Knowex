import type { AgentEvent, AgentUsage } from '../core/agent-types'

export interface ClaudeStreamResult {
  output?: string
  sessionId?: string
  usage?: AgentUsage
}

export function mapClaudeStreamEvent(value: unknown): { events: AgentEvent[]; result?: ClaudeStreamResult; permissionRequest?: boolean } {
  if (!value || typeof value !== 'object') return { events: [] }
  const item = value as Record<string, unknown>
  const type = typeof item.type === 'string' ? item.type : ''
  if (isPermissionRequest(item)) return { events: [{ type: 'error', error: 'Claude Code requested an interactive permission that Knowex cannot approve in Phase 1.' }], permissionRequest: true }
  if (type === 'result') {
    return {
      events: [{ type: 'status', status: 'completed' }],
      result: {
        output: asString(item.result),
        sessionId: asString(item.session_id ?? item.sessionId),
        usage: extractUsage(item.usage)
      }
    }
  }
  if (type === 'assistant') return { events: extractMessageEvents(item.message ?? item) }
  if (type === 'content_block_delta') return { events: mapDelta(item.delta) }
  if (type === 'content_block_start') return { events: extractContentBlockEvents(item.content_block) }
  if (type === 'system') return { events: [{ type: 'status', status: asString(item.subtype) ?? 'system' }] }
  if (type === 'error') return { events: [{ type: 'error', error: asString(item.error) ?? 'Claude Code stream error.' }] }
  return { events: [] }
}

function extractMessageEvents(message: unknown): AgentEvent[] {
  if (!message || typeof message !== 'object') return []
  const content = (message as { content?: unknown }).content
  if (!Array.isArray(content)) return []
  return content.flatMap(extractContentBlockEvents)
}

function extractContentBlockEvents(block: unknown): AgentEvent[] {
  if (!block || typeof block !== 'object') return []
  const item = block as Record<string, unknown>
  if (item.type === 'text' && typeof item.text === 'string') return [{ type: 'text', content: item.text }]
  if ((item.type === 'thinking' || item.type === 'reasoning') && typeof item.text === 'string') return [{ type: 'thinking', content: item.text }]
  if (item.type === 'tool_use') return [{ type: 'tool-use', tool: asString(item.name) ?? 'tool', callId: asString(item.id), input: item.input }]
  if (item.type === 'tool_result') return [{ type: 'tool-result', tool: 'tool', callId: asString(item.tool_use_id), output: asString(item.content) ?? '' }]
  return []
}

function mapDelta(delta: unknown): AgentEvent[] {
  if (!delta || typeof delta !== 'object') return []
  const item = delta as Record<string, unknown>
  if (typeof item.text === 'string') return [{ type: 'text', content: item.text }]
  if (typeof item.thinking === 'string') return [{ type: 'thinking', content: item.thinking }]
  return []
}

function extractUsage(value: unknown): AgentUsage | undefined {
  if (!value || typeof value !== 'object') return undefined
  const usage = value as Record<string, unknown>
  return {
    inputTokens: asNumber(usage.input_tokens ?? usage.inputTokens),
    outputTokens: asNumber(usage.output_tokens ?? usage.outputTokens),
    cacheReadTokens: asNumber(usage.cache_read_input_tokens ?? usage.cacheReadTokens),
    cacheWriteTokens: asNumber(usage.cache_creation_input_tokens ?? usage.cacheWriteTokens)
  }
}

function isPermissionRequest(item: Record<string, unknown>): boolean {
  const text = JSON.stringify(item).toLowerCase()
  return text.includes('permission') && (text.includes('request') || text.includes('approval'))
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
