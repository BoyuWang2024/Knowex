/** Invalidation transport never carries facts and never rolls back committed
 * writes when a renderer has closed or a subscriber throws. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryChangeEvents } from './memory-change-events'
import { MemoryProtocolService } from './memory-protocol-service'
import { MemorySettingsService } from './memory-settings-service'
import { DEFAULT_MEMORY_SETTINGS } from '../../shared/domain/memory'

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('Memory changes', () => {
  it('notifies settings subscribers after a successful save only', async () => {
    const changes = { publish: vi.fn() }
    const config = { getMemorySettings: vi.fn(async () => DEFAULT_MEMORY_SETTINGS), saveMemorySettings: vi.fn(async value => value) }
    const settings = new MemorySettingsService(config, changes)
    await settings.getSettings()
    expect(changes.publish).not.toHaveBeenCalled()
    await settings.saveSettings(DEFAULT_MEMORY_SETTINGS)
    expect(changes.publish).toHaveBeenCalledExactlyOnceWith('memory')
    config.saveMemorySettings.mockRejectedValueOnce(new Error('disk unavailable'))
    await expect(settings.saveSettings(DEFAULT_MEMORY_SETTINGS)).rejects.toThrow('disk unavailable')
    expect(changes.publish).toHaveBeenCalledOnce()
  })
  it('coalesces each change kind, isolates failed observers and honors unsubscribe/dispose', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const events = new MemoryChangeEvents()
    const removed = vi.fn(), active = vi.fn()
    events.subscribe(() => { throw new Error('closed renderer') })
    const remove = events.subscribe(removed)
    events.subscribe(active)
    events.publish('memory'); events.publish('memory'); events.publish('activity')
    remove()
    expect(active).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(50)
    expect(active.mock.calls).toEqual([['memory'], ['activity']])
    expect(removed).not.toHaveBeenCalled()
    events.publish('memory'); events.dispose(); events.publish('activity')
    await vi.advanceTimersByTimeAsync(100)
    expect(active).toHaveBeenCalledTimes(2)
  })

  it('publishes canonical mutations only after persistence succeeds, including background Remember', async () => {
    const changes = { publish: vi.fn() }
    let finish!: (value: unknown) => void
    const store = { remember: vi.fn(() => new Promise(resolve => { finish = resolve })), correct: vi.fn().mockRejectedValue(new Error('disk unavailable')) }
    const service = new MemoryProtocolService(store as never, { getSettings: async () => ({ enabled: true }) } as never, undefined, undefined, undefined, undefined, undefined, undefined, changes)
    const saving = service.remember({ layer: 'workspace', claim: 'Synthetic remembered fact', kind: 'fact' })
    await vi.waitFor(() => expect(store.remember).toHaveBeenCalledOnce())
    expect(changes.publish).not.toHaveBeenCalled()
    finish({ factId: 'fixture', status: 'committed' })
    await saving
    expect(changes.publish).toHaveBeenCalledExactlyOnceWith('memory')
    await expect(service.correct({ factId: 'fixture', claim: 'Failed edit', reason: 'test' })).rejects.toThrow('disk unavailable')
    expect(changes.publish).toHaveBeenCalledTimes(1)
  })
})
