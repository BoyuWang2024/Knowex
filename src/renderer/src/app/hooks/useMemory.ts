/** Renderer Memory state hook; reads only typed Memory IPC summaries and never exposes files, DB internals, or credentials. */
import { useCallback, useEffect, useState } from 'react'
import type { MemoryActivityItem, MemoryJobState, MemoryRendererState } from '@shared/domain/memory'

const EMPTY_SUMMARY: Partial<Record<MemoryJobState, number>> = {}

export function useMemory(): MemoryRendererState & {
  refresh(): Promise<void>
  saveSettings: typeof window.knowex.memory.saveSettings
  listFacts: typeof window.knowex.memory.listFacts
  listActivity(): Promise<MemoryActivityItem[]>
} {
  const [state, setState] = useState<MemoryRendererState>({
    settings: {
      enabled: false,
      injectIntoAI: false,
      backgroundExtraction: { enabled: false, paused: true, annotations: false, savedConversations: false, zoteroImports: false },
      defaultTokenBudget: 2000,
      maxTokenBudget: 4000
    },
    status: { status: 'disabled', enabled: false },
    activitySummary: EMPTY_SUMMARY,
    loading: true
  })

  const refresh = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, unavailableReason: undefined }))
    try {
      const [settings, status, activitySummary] = await Promise.all([
        window.knowex.memory.getSettings(),
        window.knowex.memory.getStatus(),
        window.knowex.memory.activitySummary()
      ])
      setState({ settings, status, activitySummary, loading: false })
    } catch (error) {
      setState((current) => ({
        ...current,
        status: { status: 'unavailable', enabled: false, degradedReason: error instanceof Error ? error.message : 'Memory unavailable' },
        loading: false,
        unavailableReason: error instanceof Error ? error.message : 'Memory unavailable'
      }))
    }
  }, [])

  useEffect(() => {
    let disposed = false
    const guardedRefresh = async (): Promise<void> => {
      if (!disposed) await refresh()
    }
    void guardedRefresh()
    const unsubscribeChanged = window.knowex.memory.onChanged?.(() => { void guardedRefresh() }) ?? (() => undefined)
    const unsubscribeActivity = window.knowex.memory.onActivityChanged?.(() => { void guardedRefresh() }) ?? (() => undefined)
    return () => {
      disposed = true
      unsubscribeChanged()
      unsubscribeActivity()
    }
  }, [refresh])

  return {
    ...state,
    refresh,
    saveSettings: window.knowex.memory.saveSettings,
    listFacts: window.knowex.memory.listFacts,
    listActivity: window.knowex.memory.listActivity
  }
}
