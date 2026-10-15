/** Settings side effects happen only after the corresponding durable mutation. */
import { describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import { DEFAULT_MEMORY_SETTINGS } from '../../shared/domain/memory'

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => Promise<unknown>>())
vi.mock('./trusted-ipc-sender', () => ({ registerTrustedHandler: (name: string, handler: (...args: unknown[]) => Promise<unknown>) => handlers.set(name, handler) }))
const { registerSettingsHandlers } = await import('./register-settings-handlers')

describe('connection deletion effects', () => {
  it('pauses extraction and refreshes the renderer after deletion, but not after a failed save', async () => {
    const aiConnections = { deleteConnection: vi.fn(async () => ({ connections: [] })) }
    const memorySettings = { getSettings: vi.fn(async () => DEFAULT_MEMORY_SETTINGS) }
    const memoryJobRunner = { pause: vi.fn() }
    const memoryEvents = { publish: vi.fn() }
    registerSettingsHandlers({ aiConnections, memorySettings, memoryJobRunner, memoryEvents } as never, vi.fn(), vi.fn())
    const event = { sender: { send: vi.fn(), isDestroyed: () => false } }
    const remove = handlers.get(IPC_CHANNELS.aiDeleteConnection)!
    await remove(event, { connectionId: 'extractor' })
    expect(memoryJobRunner.pause).toHaveBeenCalledOnce()
    expect(memoryEvents.publish).toHaveBeenCalledWith('memory')
    aiConnections.deleteConnection.mockRejectedValueOnce(new Error('disk unavailable'))
    await expect(remove(event, { connectionId: 'extractor' })).rejects.toThrow('disk unavailable')
    expect(memoryJobRunner.pause).toHaveBeenCalledOnce()
    expect(memoryEvents.publish).toHaveBeenCalledOnce()
  })

  it('keeps extraction running when its configured connection was not removed', async () => {
    const memoryJobRunner = { pause: vi.fn() }
    const memorySettings = { getSettings: async () => ({ ...DEFAULT_MEMORY_SETTINGS, enabled: true, extractionConnectionId: 'kept', backgroundExtraction: { ...DEFAULT_MEMORY_SETTINGS.backgroundExtraction, enabled: true, paused: false } }) }
    registerSettingsHandlers({ aiConnections: { deleteConnection: async () => ({ connections: [] }) }, memorySettings, memoryJobRunner, memoryEvents: { publish: vi.fn() } } as never, vi.fn(), vi.fn())
    await handlers.get(IPC_CHANNELS.aiDeleteConnection)!({ sender: { send: vi.fn(), isDestroyed: () => false } }, { connectionId: 'other' })
    expect(memoryJobRunner.pause).not.toHaveBeenCalled()
  })
})
