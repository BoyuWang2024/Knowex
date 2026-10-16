/** Resolves immutable per-request settings and maps only documented protocol
 * fields. Defaults omit the field; unsupported explicit choices fail locally. */
import type { AIInferenceOptions, AIReasoningEffort } from '../../shared/domain/ai-inference'
import { reasoningEffortsFor } from '../../shared/domain/ai-inference'
import type { StoredAIConnection } from '../storage/config-store'
import { AIError } from './ai-errors'

export function applyInferenceOptions(connection: StoredAIConnection, options?: AIInferenceOptions): StoredAIConnection {
  if (options?.connectionId && options.connectionId !== connection.id) throw new AIError('INVALID_CONFIG', 'The selected AI connection changed. Select it again.')
  const next = { ...connection, model: options?.model?.trim() || connection.model, reasoningEffort: options?.reasoningEffort ?? connection.reasoningEffort }
  if (next.reasoningEffort && !reasoningEffortsFor(next.transport, next.model).includes(next.reasoningEffort)) {
    throw new AIError('UNSUPPORTED_CAPABILITY', '该模型或协议不支持所选推理强度，请选择默认或其他强度。 / This model or protocol does not support the selected reasoning effort.')
  }
  return next
}

export function explicitReasoningEffort(effort?: AIReasoningEffort): Exclude<AIReasoningEffort, 'default'> | undefined {
  return effort === 'default' ? undefined : effort
}

export function providerReasoningFields(connection: StoredAIConnection): Record<string, unknown> {
  const checked = applyInferenceOptions(connection)
  const effort = explicitReasoningEffort(checked.reasoningEffort)
  if (!effort) return {}
  if (checked.transport === 'openai-responses') return { reasoning: { effort } }
  if (checked.transport === 'openai-chat-completions') return { reasoning_effort: effort }
  if (checked.transport === 'anthropic-messages') return { output_config: { effort } }
  return {}
}
