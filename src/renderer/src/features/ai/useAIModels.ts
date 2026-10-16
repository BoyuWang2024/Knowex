/** Shared public catalog cache: local auto-discovery is metadata-only; cloud
 * catalogs load on explicit refresh. Cache keys exclude credentials and drafts. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AIConnectionPublic, ModelDiscoveryResult } from '@shared/domain/models'
import type { DiscoverAIModelsInput } from '@shared/contracts/ipc'

const cache = new Map<string, { expires: number; result: Promise<ModelDiscoveryResult> }>()

export function useAIModels(connection?: AIConnectionPublic) {
  const key = connection ? JSON.stringify([connection.id, connection.updatedAt, connection.executablePath, connection.baseUrl, connection.modelListEndpoint]) : ''
  const [state, setState] = useState<{ key: string; result?: ModelDiscoveryResult; loading?: boolean; error?: string }>({ key: '' })
  const generation = useRef(0)
  useEffect(() => () => { generation.current++ }, [key])
  const load = useCallback(async (force = false) => {
    if (!connection) return
    const current = ++generation.current
    setState({ key, loading: true })
    try {
      let entry = cache.get(key)
      if (force || !entry || entry.expires < Date.now()) {
        const common = { id: connection.id, name: connection.name, provider: connection.provider, transport: connection.transport, model: connection.model }
        const input = connection.transport.endsWith('-cli')
          ? { ...common, executablePath: connection.executablePath }
          : { ...common, baseUrl: connection.baseUrl, endpointMode: connection.endpointMode, modelDiscovery: connection.modelDiscovery, modelListEndpoint: connection.modelListEndpoint }
        entry = { expires: Date.now() + 60_000, result: window.knowex.ai.discoverModels(input as DiscoverAIModelsInput) }
        cache.set(key, entry)
        if (cache.size > 30) cache.delete(cache.keys().next().value!)
      }
      const result = await entry.result
      if (current === generation.current) setState({ key, result, error: result.success ? undefined : result.message })
    } catch (error) { if (current === generation.current) setState({ key, error: error instanceof Error ? error.message : String(error) }) }
  }, [key])
  useEffect(() => { if (connection?.transport === 'codex-cli' && connection.executablePath) void load() }, [load])
  const current = state.key === key ? state : undefined
  return { models: current?.result?.models ?? [], loading: current?.loading ?? false, error: current?.error, refresh: () => void load(true) }
}
