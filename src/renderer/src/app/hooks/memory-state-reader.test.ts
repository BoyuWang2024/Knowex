/** Partial failures are independent: a broken activity read cannot disable
 * Memory or discard settings successfully returned by the same refresh. */
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_MEMORY_SETTINGS, type MemoryRendererState } from '@shared/domain/memory'
import { readMemoryState } from './memory-state-reader'

const previous: MemoryRendererState = { settings: DEFAULT_MEMORY_SETTINGS, status: { status: 'disabled', enabled: false }, activitySummary: { queued: 2 }, loading: true }
const enabled = { ...DEFAULT_MEMORY_SETTINGS, enabled: true, injectIntoAI: true }
function reader() {
  return { getSettings: vi.fn(async () => enabled), getStatus: vi.fn(async () => ({ status: 'ready' as const, enabled: true })), activitySummary: vi.fn(async () => ({ queued: 5 })) }
}

describe('readMemoryState', () => {
  it('keeps successful settings and status when only the activity database fails', async () => {
    const api = reader(); api.activitySummary.mockRejectedValue(new Error('Activity temporarily unavailable'))
    expect(await readMemoryState(api, previous)).toEqual({ settings: enabled, status: { status: 'ready', enabled: true }, activitySummary: { queued: 2 }, loading: false, unavailableReason: 'Activity temporarily unavailable' })
  })
  it('reports an unavailable status without claiming the saved Memory switch is off', async () => {
    const api = reader(); api.getStatus.mockRejectedValue(new Error('Status unavailable'))
    expect(await readMemoryState(api, previous)).toMatchObject({ settings: enabled, status: { status: 'unavailable', enabled: true, degradedReason: 'Status unavailable' }, activitySummary: { queued: 5 }, loading: false })
  })
  it('preserves the last settings but accepts fresh activity after a settings read failure', async () => {
    const api = reader(); api.getSettings.mockRejectedValue(new Error('Settings unavailable'))
    expect(await readMemoryState(api, { ...previous, settings: enabled })).toMatchObject({ settings: enabled, activitySummary: { queued: 5 }, status: { status: 'ready', enabled: true }, unavailableReason: 'Settings unavailable' })
  })
  it('clears the previous error after a successful refresh', async () => {
    const result = await readMemoryState(reader(), { ...previous, unavailableReason: 'Earlier error' })
    expect(result).toEqual({ settings: enabled, status: { status: 'ready', enabled: true }, activitySummary: { queued: 5 }, loading: false })
  })
})
