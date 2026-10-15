/** Renderer Memory state hook; reads only typed Memory IPC summaries and never exposes files, DB internals, or credentials. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MemoryActivityItem, MemoryJobState, MemoryRendererState } from '@shared/domain/memory'
import { readMemoryState } from './memory-state-reader'

const EMPTY_SUMMARY: Partial<Record<MemoryJobState, number>> = {}

export function useMemory(workspacePath: string | null): MemoryRendererState & {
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
  const latestState = useRef(state)
  const refreshSequence = useRef(0)

  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current
    setState(current => ({ ...current, loading: true }))
    const next = await readMemoryState(window.knowex.memory, latestState.current)
    // A later refresh (including a workspace change) owns the visible receipt.
    if (sequence !== refreshSequence.current) return
    latestState.current = next
    setState(next)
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
      refreshSequence.current++
      unsubscribeChanged()
      unsubscribeActivity()
    }
  }, [refresh, workspacePath])

  return {
    ...state,
    refresh,
    saveSettings: window.knowex.memory.saveSettings,
    listFacts: window.knowex.memory.listFacts,
    listActivity: window.knowex.memory.listActivity
  }
}
