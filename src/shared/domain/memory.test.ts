/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import { DEFAULT_MEMORY_SETTINGS, MEMORY_LIMITS, isMemoryFactId, isWorkspaceId } from './memory'

describe('Memory domain constants', () => {
  it('accepts UUID-backed Memory and workspace IDs only', () => {
    expect(isMemoryFactId('mem_123e4567-e89b-12d3-a456-426614174000')).toBe(true)
    expect(isWorkspaceId('ws_123e4567-e89b-12d3-a456-426614174000')).toBe(true)
    expect(isMemoryFactId('mem_1')).toBe(false)
    expect(isWorkspaceId('workspace-1')).toBe(false)
  })

  it('keeps Memory disabled and disconnected by default', () => {
    expect(DEFAULT_MEMORY_SETTINGS).toMatchObject({
      enabled: false,
      injectIntoAI: false,
      backgroundExtraction: { enabled: false, paused: true }
    })
    expect(DEFAULT_MEMORY_SETTINGS.extractionConnectionId).toBeUndefined()
  })

  it('publishes hard bounds from the design contract', () => {
    expect(MEMORY_LIMITS.claimMax).toBe(1000)
    expect(MEMORY_LIMITS.contextMax).toBe(500)
    expect(MEMORY_LIMITS.slotKeyMax).toBe(160)
    expect(MEMORY_LIMITS.stateReasonMax).toBe(200)
    expect(MEMORY_LIMITS.entitySlugMaxCount).toBe(8)
    expect(MEMORY_LIMITS.defaultMemoryTokenBudget).toBe(2000)
    expect(MEMORY_LIMITS.maxMemoryTokenBudget).toBe(4000)
  })
})
