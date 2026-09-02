import { describe, expect, it, vi } from 'vitest'
import type { AgentIPCEvent } from '@shared/contracts/ipc'
import { createBufferedAgentEventRouter, finalAgentAnswer, isLocalAgentStreamingTransport, startBufferedAgentStream } from './agent-stream-router'

const requestA = '00000000-0000-4000-8000-000000000001'
const requestB = '00000000-0000-4000-8000-000000000002'

describe('agent stream router', () => {
  it('selects local agent streaming only for Codex and Claude Code transports', () => {
    expect(isLocalAgentStreamingTransport('codex-cli')).toBe(true)
    expect(isLocalAgentStreamingTransport('claude-code-cli')).toBe(true)
    expect(isLocalAgentStreamingTransport('openai-responses')).toBe(false)
    expect(isLocalAgentStreamingTransport('openai-chat-completions')).toBe(false)
    expect(isLocalAgentStreamingTransport('anthropic-messages')).toBe(false)
    expect(isLocalAgentStreamingTransport(undefined)).toBe(false)
  })

  it('buffers pre-bind events, binds permanently by request id, and ignores foreign events', () => {
    let partial = ''
    const completed = vi.fn()
    const router = createBufferedAgentEventRouter({
      onText: (delta) => { partial += delta },
      onCompleted: completed,
      onCancelled: vi.fn(),
      onFailed: vi.fn()
    })

    router.accept(textEvent(requestB, 'foreign'))
    router.accept(textEvent(requestA, 'Hel'))
    router.bind(requestA)
    router.accept(textEvent(requestB, 'ignored'))
    router.accept(textEvent(requestA, 'lo'))
    router.accept({ requestId: requestA, event: { type: 'completed', output: 'Hello' } })
    router.accept(textEvent(requestA, 'late'))

    expect(partial).toBe('Hello')
    expect(completed).toHaveBeenCalledWith('Hello')
  })

  it('bounds the pre-bind buffer without treating arbitrary foreign events as owned', () => {
    let partial = ''
    const router = createBufferedAgentEventRouter({
      onText: (delta) => { partial += delta },
      onCompleted: vi.fn(),
      onCancelled: vi.fn(),
      onFailed: vi.fn()
    })

    router.accept(textEvent(requestA, 'dropped'))
    for (let index = 0; index < 128; index += 1) router.accept(textEvent(`00000000-0000-4000-8000-0000000001${index.toString().padStart(2, '0')}`, 'foreign'))
    router.accept(textEvent(requestA, 'kept'))
    router.bind(requestA)

    expect(partial).toBe('kept')
  })

  it('subscribes synchronously before start so callers can bind the resolved request id safely', async () => {
    const order: string[] = []
    let listener!: (event: AgentIPCEvent) => void
    let partial = ''
    const router = createBufferedAgentEventRouter({
      onText: (delta) => { partial += delta },
      onCompleted: vi.fn(),
      onCancelled: vi.fn(),
      onFailed: vi.fn()
    })
    const stream = startBufferedAgentStream({
      router,
      subscribe: (next) => {
        order.push('subscribe')
        listener = next
        return () => order.push('unsubscribe')
      },
      start: async () => {
        order.push('start')
        listener(textEvent(requestA, 'early'))
        return { requestId: requestA }
      }
    })

    const started = await stream.started
    expect(partial).toBe('')
    router.bind(started.requestId)
    stream.unsubscribe()

    expect(order).toEqual(['subscribe', 'start', 'unsubscribe'])
    expect(partial).toBe('early')
  })

  it('cleans a failed start subscription exactly once', async () => {
    const unsubscribe = vi.fn()
    const router = createBufferedAgentEventRouter({
      onText: vi.fn(),
      onCompleted: vi.fn(),
      onCancelled: vi.fn(),
      onFailed: vi.fn()
    })
    const stream = startBufferedAgentStream({
      router,
      subscribe: () => unsubscribe,
      start: async () => {
        throw new Error('start failed')
      }
    })

    await expect(stream.started).rejects.toThrow('start failed')
    stream.unsubscribe()

    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('uses completed output as canonical and falls back to streamed text only when empty', () => {
    expect(finalAgentAnswer('Hello!', 'Hello')).toBe('Hello!')
    expect(finalAgentAnswer('', 'streamed')).toBe('streamed')
  })
})

function textEvent(requestId: string, content: string): AgentIPCEvent {
  return { requestId, event: { type: 'text', content } }
}
