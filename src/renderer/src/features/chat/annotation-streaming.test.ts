import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { AgentIPCEvent } from '@shared/contracts/ipc'
import type { ChatMessage, RegionRecord } from '@shared/domain/models'
import { buildAnnotationAgentStartInput, cancelledAgentConversation, completedAgentConversation, createBufferedAgentEventRouter, finalAgentAnswer, isLocalAgentStreamingTransport } from './annotation-streaming'

const requestA = '00000000-0000-4000-8000-000000000001'
const requestB = '00000000-0000-4000-8000-000000000002'

describe('annotation streaming helpers', () => {
  it('selects local agent streaming only for Codex and Claude Code transports', () => {
    expect(isLocalAgentStreamingTransport('codex-cli')).toBe(true)
    expect(isLocalAgentStreamingTransport('claude-code-cli')).toBe(true)
    expect(isLocalAgentStreamingTransport('openai-responses')).toBe(false)
    expect(isLocalAgentStreamingTransport('openai-chat-completions')).toBe(false)
    expect(isLocalAgentStreamingTransport('anthropic-messages')).toBe(false)
    expect(isLocalAgentStreamingTransport(undefined)).toBe(false)
  })

  it('builds the streaming request from the same annotation ask inputs without process controls', () => {
    const history: ChatMessage[] = [
      { id: 'm1', role: 'user', content: 'Earlier question', createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 'm2', role: 'assistant', content: 'Earlier answer', createdAt: '2026-01-01T00:00:01.000Z' }
    ]

    expect(buildAnnotationAgentStartInput(region(), 'What changed?', history, 'note context', true, ['data:image/png;base64,AAAA'])).toEqual({
      regionId: 'region-1',
      question: 'What changed?',
      annotationContext: 'note context',
      includeRegionImage: true,
      imageDataUrls: ['data:image/png;base64,AAAA'],
      history: [
        { role: 'user', content: 'Earlier question' },
        { role: 'assistant', content: 'Earlier answer' }
      ]
    })
  })

  it('buffers early events, consumes only the bound request, and ignores foreign events', () => {
    let partial = ''
    const completed = vi.fn()
    const router = createBufferedAgentEventRouter({
      onText: (delta) => { partial += delta },
      onCompleted: completed,
      onCancelled: vi.fn(),
      onFailed: vi.fn()
    })

    router.accept(textEvent(requestB, 'foreign '))
    router.accept(textEvent(requestA, 'Hel'))
    router.accept(textEvent(requestA, 'lo'))
    router.bind(requestA)
    router.accept(textEvent(requestB, ' ignored'))
    router.accept({ requestId: requestA, event: { type: 'completed', output: 'Hello' } })

    expect(partial).toBe('Hello')
    expect(completed).toHaveBeenCalledWith('Hello')
  })

  it('bounds pre-bind buffering and still correlates by request id', () => {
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

  it('treats text events as deltas and uses completed output as authoritative', () => {
    let partial = ''
    let final = ''
    const router = createBufferedAgentEventRouter({
      onText: (delta) => { partial += delta },
      onCompleted: (output) => { final = finalAgentAnswer(output, partial) },
      onCancelled: vi.fn(),
      onFailed: vi.fn()
    })

    router.bind(requestA)
    router.accept(textEvent(requestA, 'Hel'))
    router.accept(textEvent(requestA, 'lo'))
    router.accept({ requestId: requestA, event: { type: 'completed', output: 'Hello' } })

    expect(partial).toBe('Hello')
    expect(final).toBe('Hello')
  })

  it('uses completed output rather than an outdated streamed snapshot', () => {
    const user = message('user-1', 'user', 'Question')
    const assistant = message('assistant-1', 'assistant', '')

    expect(completedAgentConversation([], user, assistant, 'Hello!', 'Hello')).toEqual([
      user,
      { ...assistant, status: 'complete', content: 'Hello!' }
    ])
  })

  it('creates the final assistant message when there were no streamed deltas', () => {
    const user = message('user-1', 'user', 'Question')
    const assistant = message('assistant-1', 'assistant', '')

    expect(completedAgentConversation([], user, assistant, 'Hello', '')).toEqual([
      user,
      { ...assistant, status: 'complete', content: 'Hello' }
    ])
  })

  it('falls back to accumulated streamed text when completed output is empty', () => {
    expect(finalAgentAnswer('', 'streamed answer')).toBe('streamed answer')
  })

  it('does not promote cancelled partial text into canonical assistant history', () => {
    const previous = [message('old-1', 'assistant', 'Earlier answer')]
    const user = message('user-1', 'user', 'Question')

    expect(cancelledAgentConversation(previous, user)).toEqual([...previous, user])
  })

  it('closes on cancelled or failed terminal events and ignores late text', () => {
    let partial = ''
    const cancelled = vi.fn()
    const failed = vi.fn()
    const router = createBufferedAgentEventRouter({
      onText: (delta) => { partial += delta },
      onCompleted: vi.fn(),
      onCancelled: cancelled,
      onFailed: failed
    })

    router.bind(requestA)
    router.accept(textEvent(requestA, 'partial'))
    router.accept({ requestId: requestA, event: { type: 'cancelled' } })
    router.accept(textEvent(requestA, ' late'))
    router.accept({ requestId: requestA, event: { type: 'failed', error: 'late failure' } })

    expect(partial).toBe('partial')
    expect(cancelled).toHaveBeenCalledOnce()
    expect(failed).not.toHaveBeenCalled()
  })
})

describe('AnnotationChat streaming integration guardrails', () => {
  const source = readFileSync(resolve('src/renderer/src/features/chat/AnnotationChat.tsx'), 'utf8')

  it('subscribes to agent events before starting the local agent request', () => {
    expect(source.indexOf('window.knowex.ai.agent.subscribe')).toBeGreaterThan(-1)
    expect(source.indexOf('window.knowex.ai.agent.subscribe')).toBeLessThan(source.indexOf('window.knowex.ai.agent.start'))
  })

  it('uses agent cancel only for local agent mode and preserves legacy cancel callback', () => {
    expect(source).toContain("activeMode.current === 'agent'")
    expect(source).toContain('window.knowex.ai.agent.cancel(requestId)')
    expect(source).toContain('await onCancelAsk(requestId)')
  })
})

function textEvent(requestId: string, content: string): AgentIPCEvent {
  return { requestId, event: { type: 'text', content } }
}

function message(id: string, role: ChatMessage['role'], content: string): ChatMessage {
  return { id, role, content, createdAt: '2026-01-01T00:00:00.000Z' }
}

function region(): RegionRecord {
  return {
    asset: {
      id: 'asset-1',
      kind: 'snapshot',
      anchor: { documentId: 'doc-1', pageOrSlide: 1, rect: { x: 0, y: 0, width: 1, height: 1 }, zoomAtCapture: 1 },
      createdAt: '2026-01-01T00:00:00.000Z'
    },
    note: {
      id: 'region-1',
      assetId: 'asset-1',
      title: '',
      annotation: '',
      tags: [],
      conversation: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z'
    }
  }
}
