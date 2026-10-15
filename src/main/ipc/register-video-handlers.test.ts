/** Video IPC delegates streaming to a shared manager and binds completion to its prepared workspace. */
import { describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../../shared/contracts/channels'

const captured = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())

vi.mock('./trusted-ipc-sender', () => ({
  registerTrustedHandler: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
    captured.set(channel, handler)
  })
}))

const { registerVideoHandlers } = await import('./register-video-handlers')

describe('registerVideoHandlers', () => {
  it('delegates Video agent start through the shared AgentSessionManager after Video preparation', async () => {
    const prepared = { workspacePath: 'D:\\fixture-workspace', connection: { transport: 'claude-code-cli' }, request: { messages: [], images: [] } }
    const services = {
      video: {
        open: vi.fn(),
        list: vi.fn(),
        updatePosition: vi.fn(),
        captureFrame: vi.fn(),
        ask: vi.fn(),
        prepareAgentAsk: vi.fn(async () => prepared),
        registerPendingAgentAsk: vi.fn(),
        discardAgentAsk: vi.fn(),
        completeAgentAsk: vi.fn(),
        cancel: vi.fn(),
        listKnowledge: vi.fn(),
        updateKnowledge: vi.fn(),
        importTranscript: vi.fn(),
        transcriptWindow: vi.fn()
      },
      agentSessions: {
        startPrepared: vi.fn(async (_owner: unknown, _prepared: unknown, hooks?: { onStarted?(requestId: string): void }) => {
          const requestId = crypto.randomUUID()
          hooks?.onStarted?.(requestId)
          return { requestId }
        })
      }
    }

    registerVideoHandlers(services as never)

    const input = { videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 1, history: [] }
    await expect(captured.get(IPC_CHANNELS.videoAgentAskStart)?.({ sender: { id: 7 } } as never, input)).resolves.toHaveProperty('requestId')

    expect(services.video.prepareAgentAsk).toHaveBeenCalledWith(input)
    expect(services.agentSessions.startPrepared).toHaveBeenCalledWith({ id: 7 }, prepared, expect.objectContaining({
      onStarted: expect.any(Function),
      onTerminal: expect.any(Function)
    }))
    expect(services.video.registerPendingAgentAsk).toHaveBeenCalledWith(expect.any(String), 7, input, prepared.workspacePath)
  })

  it('discards pending Video completions when agent terminal is not a delivered completion', async () => {
    const prepared = { connection: { transport: 'claude-code-cli' }, request: { messages: [], images: [] } }
    let hooks: { onTerminal(requestId: string, terminal: { type: string }, delivered: boolean): void } | undefined
    const services = {
      video: {
        open: vi.fn(),
        list: vi.fn(),
        updatePosition: vi.fn(),
        captureFrame: vi.fn(),
        ask: vi.fn(),
        prepareAgentAsk: vi.fn(async () => prepared),
        registerPendingAgentAsk: vi.fn(),
        discardAgentAsk: vi.fn(),
        completeAgentAsk: vi.fn(),
        cancel: vi.fn(),
        listKnowledge: vi.fn(),
        updateKnowledge: vi.fn(),
        importTranscript: vi.fn(),
        transcriptWindow: vi.fn()
      },
      agentSessions: {
        startPrepared: vi.fn(async (_owner: unknown, _prepared: unknown, lifecycleHooks?: { onTerminal(requestId: string, terminal: { type: string }, delivered: boolean): void }) => {
          hooks = lifecycleHooks
          return { requestId: '00000000-0000-4000-8000-000000000001' }
        })
      }
    }

    registerVideoHandlers(services as never)
    await captured.get(IPC_CHANNELS.videoAgentAskStart)?.({ sender: { id: 7 } } as never, { videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 1, history: [] })
    hooks?.onTerminal('00000000-0000-4000-8000-000000000001', { type: 'cancelled' }, true)
    hooks?.onTerminal('00000000-0000-4000-8000-000000000002', { type: 'completed' }, false)

    expect(services.video.discardAgentAsk).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001')
    expect(services.video.discardAgentAsk).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000002')
  })

  it('finalizes Video agent completion through VideoService only once', async () => {
    const services = {
      video: {
        open: vi.fn(),
        list: vi.fn(),
        updatePosition: vi.fn(),
        captureFrame: vi.fn(),
        ask: vi.fn(),
        prepareAgentAsk: vi.fn(),
        registerPendingAgentAsk: vi.fn(),
        discardAgentAsk: vi.fn(),
        completeAgentAsk: vi.fn(async () => ({ answer: 'A', item: { id: 'vk-1' } })),
        cancel: vi.fn(),
        listKnowledge: vi.fn(),
        updateKnowledge: vi.fn(),
        importTranscript: vi.fn(),
        transcriptWindow: vi.fn()
      },
      agentSessions: {
        startPrepared: vi.fn()
      }
    }

    registerVideoHandlers(services as never)

    const input = { requestId: '00000000-0000-4000-8000-000000000001', answer: 'A' }
    await expect(captured.get(IPC_CHANNELS.videoAgentAskComplete)?.({ sender: { id: 7 } } as never, input)).resolves.toMatchObject({ answer: 'A' })

    expect(services.video.completeAgentAsk).toHaveBeenCalledOnce()
    expect(services.video.completeAgentAsk).toHaveBeenCalledWith(input, 7)
    expect(services.agentSessions.startPrepared).not.toHaveBeenCalled()
  })
})
