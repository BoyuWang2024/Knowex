import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../shared/contracts/channels'

const electronMock = vi.hoisted(() => ({
  exposed: undefined as unknown,
  handlers: new Map<string, Set<(...args: unknown[]) => void>>(),
  contextBridge: {
    exposeInMainWorld: vi.fn((_name: string, api: unknown) => {
      electronMock.exposed = api
    })
  },
  ipcRenderer: {
    invoke: vi.fn(),
    on: vi.fn((channel: string, handler: (...args: unknown[]) => void) => {
      const handlers = electronMock.handlers.get(channel) ?? new Set()
      handlers.add(handler)
      electronMock.handlers.set(channel, handlers)
    }),
    removeListener: vi.fn((channel: string, handler: (...args: unknown[]) => void) => {
      electronMock.handlers.get(channel)?.delete(handler)
    })
  }
}))

vi.mock('electron', () => electronMock)

await import('./index')

describe('preload agent API', () => {
  beforeEach(() => {
    electronMock.ipcRenderer.invoke.mockClear()
    electronMock.ipcRenderer.on.mockClear()
    electronMock.ipcRenderer.removeListener.mockClear()
    electronMock.handlers.clear()
  })

  it('invokes start/cancel through narrow channels', async () => {
    const api = electronMock.exposed as { ai: { agent: { start(input: unknown): Promise<unknown>; cancel(requestId: string): Promise<unknown> } } }
    await api.ai.agent.start({ regionId: 'r1', question: 'Q', history: [] })
    await api.ai.agent.cancel('00000000-0000-4000-8000-000000000000')

    expect(electronMock.ipcRenderer.invoke).toHaveBeenNthCalledWith(1, IPC_CHANNELS.aiAgentStart, { regionId: 'r1', question: 'Q', history: [] })
    expect(electronMock.ipcRenderer.invoke).toHaveBeenNthCalledWith(2, IPC_CHANNELS.aiAgentCancel, { requestId: '00000000-0000-4000-8000-000000000000' })
  })

  it('subscribes, validates payloads, and unsubscribes the exact listener', () => {
    const api = electronMock.exposed as { ai: { agent: { subscribe(listener: (event: unknown) => void): () => void } } }
    const listener = vi.fn()
    const unsubscribe = api.ai.agent.subscribe(listener)
    const [handler] = [...(electronMock.handlers.get(IPC_CHANNELS.aiAgentEvent) ?? [])]
    const valid = { requestId: crypto.randomUUID(), event: { type: 'text', content: 'hello' } }

    handler({}, valid)
    handler({}, { requestId: 'bad', event: { type: 'raw', payload: {} } })
    unsubscribe()
    for (const remaining of electronMock.handlers.get(IPC_CHANNELS.aiAgentEvent) ?? []) {
      remaining({}, { requestId: crypto.randomUUID(), event: { type: 'text', content: 'ignored' } })
    }

    expect(listener).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledWith(valid)
    expect(electronMock.ipcRenderer.removeListener).toHaveBeenCalledWith(IPC_CHANNELS.aiAgentEvent, handler)
  })

  it('supports multiple subscribers and cleans each listener up independently', () => {
    const api = electronMock.exposed as { ai: { agent: { subscribe(listener: (event: unknown) => void): () => void } } }
    const listenerA = vi.fn()
    const listenerB = vi.fn()
    const unsubscribeA = api.ai.agent.subscribe(listenerA)
    const unsubscribeB = api.ai.agent.subscribe(listenerB)
    const first = { requestId: crypto.randomUUID(), event: { type: 'status', status: 'running' } }
    const second = { requestId: crypto.randomUUID(), event: { type: 'completed', output: 'done' } }

    for (const handler of electronMock.handlers.get(IPC_CHANNELS.aiAgentEvent) ?? []) handler({}, first)
    unsubscribeA()
    for (const handler of electronMock.handlers.get(IPC_CHANNELS.aiAgentEvent) ?? []) handler({}, second)
    unsubscribeB()
    for (let index = 0; index < 100; index += 1) {
      const unsubscribe = api.ai.agent.subscribe(vi.fn())
      unsubscribe()
    }

    expect(listenerA).toHaveBeenCalledTimes(1)
    expect(listenerB).toHaveBeenCalledTimes(2)
    expect(electronMock.handlers.get(IPC_CHANNELS.aiAgentEvent)?.size).toBe(0)
  })

  it('drops malformed agent events without breaking future valid events', () => {
    const api = electronMock.exposed as { ai: { agent: { subscribe(listener: (event: unknown) => void): () => void } } }
    const listener = vi.fn()
    api.ai.agent.subscribe(listener)
    const [handler] = [...(electronMock.handlers.get(IPC_CHANNELS.aiAgentEvent) ?? [])]
    const valid = { requestId: crypto.randomUUID(), event: { type: 'thinking', content: 'safe' } }

    handler({}, { requestId: 'bad', event: { type: 'text', content: 'hello' } })
    handler({}, { requestId: crypto.randomUUID(), event: { type: 'raw', payload: {} } })
    handler({}, { requestId: crypto.randomUUID(), event: { type: 'text', content: 'x'.repeat(70_000) } })
    handler({}, { requestId: crypto.randomUUID(), event: { type: 'completed' } })
    expect(() => handler({}, valid)).not.toThrow()

    expect(listener).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledWith(valid)
  })
})

describe('preload video agent API', () => {
  beforeEach(() => {
    electronMock.ipcRenderer.invoke.mockClear()
  })

  it('invokes Video streaming start and completion through narrow domain channels', async () => {
    const api = electronMock.exposed as {
      video: {
        startAgentAsk(input: unknown): Promise<unknown>
        completeAgentAsk(input: unknown): Promise<unknown>
      }
    }
    const input = { videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 5, history: [] }

    await api.video.startAgentAsk(input)
    await api.video.completeAgentAsk({ requestId: '00000000-0000-4000-8000-000000000000', answer: 'A' })

    expect(electronMock.ipcRenderer.invoke).toHaveBeenNthCalledWith(1, IPC_CHANNELS.videoAgentAskStart, input)
    expect(electronMock.ipcRenderer.invoke).toHaveBeenNthCalledWith(2, IPC_CHANNELS.videoAgentAskComplete, { requestId: '00000000-0000-4000-8000-000000000000', answer: 'A' })
  })
})
