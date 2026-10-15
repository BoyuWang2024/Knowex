/** Reads the three public Memory summaries for useMemory. UI state must not
 * expose credentials or discard successfully read values when one source fails. */
import type { MemoryRendererState } from '@shared/domain/memory'

type MemoryReader = Pick<typeof window.knowex.memory, 'getSettings' | 'getStatus' | 'activitySummary'>

export async function readMemoryState(api: MemoryReader, previous: MemoryRendererState): Promise<MemoryRendererState> {
  const results = await Promise.allSettled([api.getSettings(), api.getStatus(), api.activitySummary()])
  const [settingsRead, statusRead, activityRead] = results
  const settings = settingsRead.status === 'fulfilled' ? settingsRead.value : previous.settings
  const reasons = results.flatMap(result => result.status === 'rejected' ? [errorMessage(result.reason)] : [])
  return {
    settings,
    status: statusRead.status === 'fulfilled' ? statusRead.value : { status: 'unavailable', enabled: settings.enabled, degradedReason: errorMessage(statusRead.reason) },
    activitySummary: activityRead.status === 'fulfilled' ? activityRead.value : previous.activitySummary,
    loading: false,
    ...(reasons.length ? { unavailableReason: [...new Set(reasons)].join('; ') } : {})
  }
}

function errorMessage(error: unknown): string { return error instanceof Error ? error.message : String(error) }
