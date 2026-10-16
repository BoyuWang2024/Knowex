/** Shared, secret-free choices used by every AI surface and transport. "default"
 * explicitly inherits provider/CLI behavior; omission inherits the connection. */
import type { AITransport } from './settings'

export const AI_REASONING_EFFORTS = ['default', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const
export type AIReasoningEffort = typeof AI_REASONING_EFFORTS[number]
export interface AIInferenceOptions {
  connectionId?: string
  model?: string
  reasoningEffort?: AIReasoningEffort
}

/** Available protocol values, not a claim that every model accepts every level.
 * Unknown model IDs remain usable; the provider is authoritative on availability. */
export function reasoningEffortsFor(transport?: AITransport, model = ''): readonly AIReasoningEffort[] {
  if (transport === 'anthropic-messages' || transport === 'claude-code-cli') return ['default', 'low', 'medium', 'high', 'xhigh', 'max']
  if (/^gpt-6\.1(?:-|$)/i.test(model)) return AI_REASONING_EFFORTS.filter(value => value !== 'none' && value !== 'minimal')
  if (/^gpt-6-astra(?:-|$)/i.test(model)) return AI_REASONING_EFFORTS.filter(value => value !== 'none')
  if (/^gpt-4(?:o|\.1)(?:-|$)/i.test(model)) return ['default']
  return AI_REASONING_EFFORTS
}
