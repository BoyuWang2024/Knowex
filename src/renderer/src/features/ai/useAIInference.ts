/** Per-task parameter drafts survive panel switches, never mutate saved
 * connections, and refresh public settings after connection edits. */
import { useEffect, useState } from 'react'
import type { AIConnectionPublic, AIInferenceOptions } from '@shared/domain/models'

const drafts = new Map<string, AIInferenceOptions>()
export const AI_SETTINGS_CHANGED = 'knowex:ai-settings-changed'

export function useAIInference(scope: string) {
  const [connections, setConnections] = useState<AIConnectionPublic[]>([])
  const [state, setState] = useState({ scope, value: drafts.get(scope) ?? {} as AIInferenceOptions })
  const [error, setError] = useState('')
  const value = state.scope === scope ? state.value : drafts.get(scope) ?? {}
  useEffect(() => {
    let disposed = false
    const refresh = (): void => { void window.knowex.ai.getSettings().then(settings => { if (!disposed) { setConnections(settings.connections.filter(item => item.configured)); setError('') } }).catch(error => { if (!disposed) setError(String(error)) }) }
    refresh()
    window.addEventListener(AI_SETTINGS_CHANGED, refresh)
    window.addEventListener('focus', refresh)
    return () => { disposed = true; window.removeEventListener(AI_SETTINGS_CHANGED, refresh); window.removeEventListener('focus', refresh) }
  }, [])
  const connection = value.connectionId ? connections.find(item => item.id === value.connectionId) : connections.find(item => item.active) ?? connections[0]
  const setValue = (next: AIInferenceOptions): void => {
    drafts.delete(scope); drafts.set(scope, { ...next })
    if (drafts.size > 100) drafts.delete(drafts.keys().next().value!)
    setState({ scope, value: { ...next } })
  }
  // Copy concrete displayed values at dispatch so a later settings change cannot
  // change what a delayed request sends. Undefined model preserves CLI defaults.
  const snapshot = (): AIInferenceOptions => ({ connectionId: connection?.id ?? value.connectionId, model: value.model?.trim() || connection?.model, reasoningEffort: value.reasoningEffort ?? connection?.reasoningEffort ?? 'default' })
  return { connections, connection, value, setValue, snapshot, error }
}
