import type { AgentEvent, AgentUsage } from '../core/agent-types'

export interface CodexTurnState {
  completed?: boolean
  sessionId?: string
  usage?: AgentUsage
}

export function mapCodexNotification(method: string, params: unknown, state: CodexTurnState): AgentEvent[] {
  const payload = params && typeof params === 'object' ? params as Record<string, unknown> : {}
  if (method === 'thread/started') {
    const thread = payload.thread && typeof payload.thread === 'object' ? payload.thread as Record<string, unknown> : undefined
    state.sessionId = asString(thread?.id ?? thread?.threadId)
    return [{ type: 'status', status: 'thread-started' }]
  }
  if (method === 'thread/status/changed') return [{ type: 'status', status: asString(payload.status) ?? 'status-changed' }]
  if (method === 'turn/started') return [{ type: 'status', status: 'turn-started' }]
  if (method === 'turn/completed') {
    state.completed = true
    return [{ type: 'status', status: 'turn-completed' }]
  }
  if (method === 'item/agentMessage/delta') {
    const content = asString(payload.delta) ?? ''
    return content ? [{ type: 'text', content }] : []
  }
  if (method === 'item/reasoning/summaryTextDelta' || method === 'item/reasoning/textDelta') {
    const content = asString(payload.delta ?? payload.text) ?? ''
    return content ? [{ type: 'thinking', content }] : []
  }
  if (method === 'item/reasoning/summaryPartAdded') {
    const content = asString(payload.text ?? payload.summary) ?? ''
    return content ? [{ type: 'thinking', content }] : []
  }
  if (method === 'thread/tokenUsage/updated') {
    state.usage = extractUsage(payload.tokenUsage)
    return state.usage ? [{ type: 'usage', usage: state.usage }] : []
  }
  if (method === 'error') return [{ type: 'error', error: asString(payload.message ?? payload.error) ?? 'Codex app-server protocol error.' }]
  return []
}

function extractUsage(value: unknown): AgentUsage | undefined {
  if (!value || typeof value !== 'object') return undefined
  const envelope = value as Record<string, unknown>
  const usage = envelope.total && typeof envelope.total === 'object' ? envelope.total as Record<string, unknown> : envelope
  return {
    inputTokens: asNumber(usage.input_tokens ?? usage.inputTokens ?? usage.total_input_tokens),
    outputTokens: asNumber(usage.output_tokens ?? usage.outputTokens ?? usage.total_output_tokens),
    cacheReadTokens: asNumber(usage.cache_read_input_tokens ?? usage.cached_input_tokens ?? usage.cachedInputTokens),
    cacheWriteTokens: asNumber(usage.cache_creation_input_tokens ?? usage.cacheWriteInputTokens)
  }
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
