/** Exercises request ownership, cancellation and evidence handoff without
 * launching providers or reading user workspaces. */
import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentStartInput } from '../../../shared/contracts/schemas/agent'
import { LocalAgentRuntime } from '../runtime/local-agent-runtime'
import { createAgentSession, type AgentSessionController } from '../core/agent-session'
import type { LocalAgentBackend } from '../core/agent-backend'
import type { PreparedAIAsk } from '../../ai/ai-service'
import { AgentSessionManager } from './agent-session-manager'
import type { AgentEvent, AgentRequest, AgentResult, AgentSession } from '../core/agent-types'

const input: AgentStartInput = {
  regionId: 'region-1',
  question: 'What changed?',
  history: [],
  imageDataUrls: []
}

function prepared(overrides: Partial<PreparedAIAsk['connection']> = {}, images = false): PreparedAIAsk {
  return {
    connection: {
      id: 'active-local',
      name: 'Claude',
      provider: 'claude-code',
      transport: 'claude-code-cli',
      executablePath: 'C:\\Tools\\claude.exe',
      model: 'sonnet',
      capabilities: { text: true, vision: false, streaming: false },
      timeoutMs: 90_000,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      ...overrides
    },
    request: {
      systemPrompt: 'system',
      evidenceText: 'evidence',
      messages: [{ role: 'user', content: 'What changed?' }],
      images: images ? [{ mimeType: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }] : []
    }
  }
}

describe('AgentSessionManager', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('cancels external video preparation before hooks or backend can run', async () => {
    const requestId = crypto.randomUUID()
    let finish!: (value: PreparedAIAsk) => void
    const execute = vi.fn(), hooks = vi.fn(() => ({ onStarted: vi.fn() }))
    const manager = new AgentSessionManager({ prepareAsk: vi.fn() }, runtimeWithBackend({ execute }))
    const owner = new FakeWebContents(1)
    const starting = manager.startWithPreparation(owner as never, () => new Promise<PreparedAIAsk>(resolve => { finish = resolve }), { requestId, hooks })
    const assertion = expect(starting).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
    expect(manager.cancel(owner as never, requestId)).toEqual({ cancelled: true })
    finish(prepared())
    await assertion
    expect(hooks).not.toHaveBeenCalled(); expect(execute).not.toHaveBeenCalled()
    expect(manager.activeCount()).toBe(0)
    await manager.dispose()
  })

  it('cleans the reserved session if its domain start hook rejects before execution', async () => {
    const execute = vi.fn()
    const owner = new FakeWebContents(1)
    const manager = new AgentSessionManager({ prepareAsk: vi.fn() }, runtimeWithBackend({ execute }))
    await expect(manager.startPrepared(owner as never, prepared(), { onStarted() { throw new Error('domain changed') } })).rejects.toThrow('domain changed')
    expect(manager.activeCount()).toBe(0)
    expect(owner.listenerCount('destroyed')).toBe(0)
    expect(execute).not.toHaveBeenCalled()
    await manager.dispose()
  })

  it('allows the owner to cancel preparation by its provisional request id and never launches late work', async () => {
    const requestId = crypto.randomUUID()
    let finish!: (value: PreparedAIAsk) => void
    const execute = vi.fn()
    const manager = new AgentSessionManager({ prepareAsk: () => new Promise(resolve => { finish = resolve }) }, runtimeWithBackend({ execute }), 1)
    const owner = new FakeWebContents(1)
    const starting = manager.start(owner as never, { ...input, requestId })
    const assertion = expect(starting).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
    expect(manager.cancel(new FakeWebContents(2) as never, requestId)).toEqual({ cancelled: false })
    expect(manager.cancel(owner as never, requestId)).toEqual({ cancelled: true })
    finish(prepared())
    await assertion
    expect(execute).not.toHaveBeenCalled()
    expect(owner.listenerCount('destroyed')).toBe(0)
    await manager.dispose()
  })

  it('bounds preparation and frees its concurrency slot when it never resolves', async () => {
    vi.useFakeTimers()
    const execute = vi.fn()
    const manager = new AgentSessionManager({ prepareAsk: () => new Promise(() => {}) }, runtimeWithBackend({ execute }), 1)
    const starting = manager.start(new FakeWebContents(1) as never, input)
    const assertion = expect(starting).rejects.toMatchObject({ code: 'TIMEOUT' })
    await vi.advanceTimersByTimeAsync(90_000)
    expect(manager.activeCount()).toBe(0)
    await assertion
    expect(execute).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    await manager.dispose()
  }, 2000)

  it('rejects duplicate provisional ids without replacing their owner and cancels preparation on owner destruction', async () => {
    const requestId = crypto.randomUUID()
    const execute = vi.fn()
    const manager = new AgentSessionManager({ prepareAsk: () => new Promise(() => {}) }, runtimeWithBackend({ execute }))
    const owner = new FakeWebContents(1)
    const starting = manager.start(owner as never, { ...input, requestId })
    const assertion = expect(starting).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
    await expect(manager.start(new FakeWebContents(2) as never, { ...input, requestId })).rejects.toMatchObject({ code: 'BUSY' })
    expect(manager.activeCount()).toBe(1)
    owner.emit('destroyed')
    await assertion
    expect(manager.activeCount()).toBe(0)
    expect(execute).not.toHaveBeenCalled()
    await manager.dispose()
  })

  it('counts preparation time against the selected connection budget before any backend starts', async () => {
    vi.useFakeTimers()
    let finish!: (value: PreparedAIAsk) => void
    const execute = vi.fn()
    const manager = new AgentSessionManager({ prepareAsk: () => new Promise(resolve => { finish = resolve }) }, runtimeWithBackend({ execute }))
    const starting = manager.start(new FakeWebContents(1) as never, input)
    const assertion = expect(starting).rejects.toMatchObject({ code: 'TIMEOUT' })
    await vi.advanceTimersByTimeAsync(11_000)
    finish(prepared({ timeoutMs: 10_000 }))
    await assertion
    expect(execute).not.toHaveBeenCalled()
    await manager.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('aborts pending preparation on disposal and rejects its late result', async () => {
    let finish!: (value: PreparedAIAsk) => void
    const execute = vi.fn()
    const manager = new AgentSessionManager({ prepareAsk: () => new Promise(resolve => { finish = resolve }) }, runtimeWithBackend({ execute }))
    const owner = new FakeWebContents(1)
    const starting = manager.start(owner as never, input)
    const assertion = expect(starting).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
    await manager.dispose()
    finish(prepared())
    await assertion
    expect(execute).not.toHaveBeenCalled()
    expect(owner.listenerCount('destroyed')).toBe(0)
  })

  it('generates a requestId, routes ordered events to only the owning WebContents, and sends one terminal event', async () => {
    let controller!: AgentSessionController
    const runtime = runtimeWithBackend({
      execute: vi.fn(async () => {
        controller = createAgentSession()
        return controller.session
      })
    })
    const owner = new FakeWebContents(1)
    const other = new FakeWebContents(2)
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtime)

    const { requestId } = await manager.start(owner as never, input)
    await settle()
    controller.emit({ type: 'status', status: 'started' })
    controller.emit({ type: 'text', content: 'hello' })
    controller.complete({ status: 'completed', output: 'hello' })
    await manager.dispose()

    expect(requestId).toMatch(/[0-9a-f-]{36}/)
    expect(owner.sent.map((entry) => entry.payload.event.type)).toEqual(['status', 'text', 'completed'])
    expect(owner.sent.every((entry) => entry.payload.requestId === requestId)).toBe(true)
    expect(other.sent).toEqual([])
    expect(owner.sent.filter((entry) => ['completed', 'failed', 'cancelled'].includes(entry.payload.event.type))).toHaveLength(1)
    expect(owner.listenerCount('destroyed')).toBe(0)
  })

  it('does not lose events from a backend that completes immediately after start', async () => {
    const runtime = runtimeWithBackend({
      execute: vi.fn(async () => {
        const controller = createAgentSession()
        controller.emit({ type: 'text', content: 'instant' })
        controller.complete({ status: 'completed', output: 'instant' })
        return controller.session
      })
    })
    const owner = new FakeWebContents(1)
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtime)

    const { requestId } = await manager.start(owner as never, input)
    await waitFor(() => owner.sent.some((entry) => entry.payload.event.type === 'completed'))

    expect(owner.sent.map((entry) => entry.payload)).toEqual([
      { requestId, event: { type: 'text', content: 'instant' } },
      { requestId, event: { type: 'completed', output: 'instant', usage: undefined } }
    ])
  })

  it('rejects cloud transports and Codex/Claude local image requests before spawning a backend', async () => {
    const execute = vi.fn()
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared({ provider: 'openai', transport: 'openai-responses', executablePath: undefined })) }, runtimeWithBackend({ execute }))

    await expect(manager.start(new FakeWebContents(1) as never, input)).rejects.toMatchObject({ code: 'UNSUPPORTED_TRANSPORT' })
    expect(execute).not.toHaveBeenCalled()

    const claudeImageManager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared({ transport: 'claude-code-cli' }, true)) }, runtimeWithBackend({ execute }))
    await expect(claudeImageManager.start(new FakeWebContents(1) as never, input)).rejects.toMatchObject({ code: 'UNSUPPORTED_TRANSPORT' })
    expect(execute).not.toHaveBeenCalled()
  })

  it('forwards Codex screenshot evidence through the reader streaming route', async () => {
    const evidence = prepared({ provider: 'codex', transport: 'codex-cli' }, true)
    const execute = vi.fn(async (_request: AgentRequest) => {
      const controller = createAgentSession()
      controller.complete({ status: 'completed', output: 'image answer' })
      return controller.session
    })
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => evidence) }, runtimeWithBackend({ execute }))
    const owner = new FakeWebContents(1)
    await manager.start(owner as never, input)
    await waitFor(() => owner.sent.some(entry => entry.payload.event.type === 'completed'))
    expect(execute.mock.calls[0][0]).toMatchObject({ images: evidence.request.images })
  })

  it('starts already prepared domain requests through the same local agent safety checks', async () => {
    const execute = vi.fn(async () => {
      const controller = createAgentSession()
      controller.complete({ status: 'completed', output: 'done' })
      return controller.session
    })
    const prepareAsk = vi.fn()
    const manager = new AgentSessionManager({ prepareAsk }, runtimeWithBackend({ execute }))
    const owner = new FakeWebContents(1)

    const { requestId } = await manager.startPrepared(owner as never, prepared())
    await waitFor(() => owner.sent.some((entry) => entry.payload.event.type === 'completed'))

    expect(requestId).toMatch(/[0-9a-f-]{36}/)
    expect(prepareAsk).not.toHaveBeenCalled()
    expect(execute).toHaveBeenCalledOnce()
    expect(owner.sent.at(-1)?.payload).toMatchObject({ requestId, event: { type: 'completed', output: 'done' } })
  })

  it('notifies prepared domain hooks after request id allocation and terminal delivery', async () => {
    const order: string[] = []
    const execute = vi.fn(async () => {
      const controller = createAgentSession()
      controller.complete({ status: 'completed', output: 'done' })
      return controller.session
    })
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({ execute }))
    const owner = new FakeWebContents(1)

    const { requestId } = await manager.startPrepared(owner as never, prepared(), {
      onStarted: (id) => order.push(`started:${id}`),
      onTerminal: (id, terminal, delivered) => order.push(`terminal:${id}:${terminal.type}:${delivered}`)
    })
    await waitFor(() => owner.sent.some((entry) => entry.payload.event.type === 'completed'))

    expect(order).toEqual([
      `started:${requestId}`,
      `terminal:${requestId}:completed:true`
    ])
  })

  it('reports undelivered prepared terminals when owner IPC send fails', async () => {
    const terminals: Array<{ type: string; delivered: boolean }> = []
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async () => {
        const controller = createAgentSession()
        controller.complete({ status: 'completed', output: 'done' })
        return controller.session
      })
    }))
    const owner = new FakeWebContents(1)
    owner.throwOnSend = true

    await manager.startPrepared(owner as never, prepared(), {
      onTerminal: (_id, terminal, delivered) => terminals.push({ type: terminal.type, delivered })
    })
    await waitFor(() => manager.activeCount() === 0)

    expect(terminals).toEqual([{ type: 'completed', delivered: false }])
  })

  it('notifies prepared hooks for cancelled terminals so domain state can be discarded', async () => {
    let controller!: AgentSessionController
    const terminals: string[] = []
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async () => {
        controller = createAgentSession()
        return controller.session
      })
    }))
    const owner = new FakeWebContents(1)

    const { requestId } = await manager.startPrepared(owner as never, prepared(), {
      onTerminal: (id, terminal, delivered) => terminals.push(`${id}:${terminal.type}:${delivered}`)
    })
    await settle()
    manager.cancel(owner as never, requestId)
    controller.complete({ status: 'cancelled', output: '' })
    await waitFor(() => terminals.length === 1)

    expect(terminals).toEqual([`${requestId}:cancelled:true`])
  })

  it('rejects prepared image requests before spawning a local backend', async () => {
    const execute = vi.fn()
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({ execute }))

    await expect(manager.startPrepared(new FakeWebContents(1) as never, prepared({}, true))).rejects.toMatchObject({ code: 'UNSUPPORTED_TRANSPORT' })

    expect(execute).not.toHaveBeenCalled()
  })

  it('enforces cancel ownership and cancellation on renderer destruction', async () => {
    let controller!: AgentSessionController
    let signal: AbortSignal | undefined
    const runtime = runtimeWithBackend({
      execute: vi.fn(async (_request, options) => {
        signal = options.signal
        controller = createAgentSession()
        return controller.session
      })
    })
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtime)
    const owner = new FakeWebContents(1)
    const other = new FakeWebContents(2)
    const { requestId } = await manager.start(owner as never, input)
    await settle()

    expect(manager.cancel(other as never, requestId)).toEqual({ cancelled: false })
    expect(signal?.aborted).toBe(false)
    expect(manager.cancel(owner as never, requestId)).toEqual({ cancelled: true })
    expect(signal?.aborted).toBe(true)
    controller.complete({ status: 'cancelled', output: '' })
    await settle()

    const destroyedOwner = new FakeWebContents(3)
    const second = await manager.start(destroyedOwner as never, input)
    await settle()
    destroyedOwner.emit('destroyed')
    expect(signal?.aborted).toBe(true)
    expect(manager.cancel(destroyedOwner as never, second.requestId)).toEqual({ cancelled: true })
  })

  it('keeps agent cancellation isolated from unrelated legacy request ids', () => {
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async () => createAgentSession().session)
    }))

    expect(manager.cancel(new FakeWebContents(1) as never, crypto.randomUUID())).toEqual({ cancelled: false })
  })

  it('bounds concurrency and releases slots after completion', async () => {
    let controller!: AgentSessionController
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async () => {
        controller = createAgentSession()
        return controller.session
      })
    }), 1)

    await manager.start(new FakeWebContents(1) as never, input)
    await expect(manager.start(new FakeWebContents(2) as never, input)).rejects.toMatchObject({ code: 'BUSY' })
    controller.complete({ status: 'completed', output: 'done' })
    await waitFor(() => manager.activeCount() === 0)
    await expect(manager.start(new FakeWebContents(3) as never, input)).resolves.toHaveProperty('requestId')
  })

  it('reserves concurrency slots before async preparation resolves', async () => {
    let releasePrepare!: () => void
    const prepareAsk = vi.fn(async () => {
      await new Promise<void>((resolve) => {
        releasePrepare = resolve
      })
      return prepared()
    })
    const manager = new AgentSessionManager({ prepareAsk }, runtimeWithBackend({
      execute: vi.fn(async () => createAgentSession().session)
    }), 1)

    const first = manager.start(new FakeWebContents(1) as never, input)
    const second = manager.start(new FakeWebContents(2) as never, input)
    await expect(second).rejects.toMatchObject({ code: 'BUSY' })
    releasePrepare()
    await expect(first).resolves.toHaveProperty('requestId')
    expect(prepareAsk).toHaveBeenCalledTimes(1)
  })

  it('sanitizes tool payloads and sensitive error text before IPC', async () => {
    let controller!: AgentSessionController
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async () => {
        controller = createAgentSession()
        return controller.session
      })
    }))
    const owner = new FakeWebContents(1)

    await manager.start(owner as never, input)
    await settle()
    controller.emit({ type: 'tool-use', tool: 'Bash', input: { path: 'C:\\Users\\someone\\.ssh\\id_rsa', token: 'AUTH_TOKEN_SENTINEL' } })
    controller.emit({ type: 'tool-result', tool: 'Read', output: 'TOP_SECRET_PROMPT_123 sk-secret-example123' })
    controller.complete({ status: 'failed', output: '', error: 'failed Authorization: Bearer secret-value /Users/name/.ssh/id_rsa /home/user/.ssh/id_rsa C:\\Users\\someone\\.ssh\\id_rsa' })
    await waitFor(() => owner.sent.some((entry) => entry.payload.event.type === 'failed'))

    const payload = JSON.stringify(owner.sent)
    expect(payload).toContain('Tool input omitted')
    expect(payload).toContain('Tool result omitted')
    expect(payload).not.toContain('AUTH_TOKEN_SENTINEL')
    expect(payload).not.toContain('id_rsa')
    expect(payload).not.toContain('sk-secret-example')
    expect(payload).not.toContain('secret-value')
  })

  it('cleans up after timeout terminal results', async () => {
    let controller!: AgentSessionController
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async () => {
        controller = createAgentSession()
        return controller.session
      })
    }))
    const owner = new FakeWebContents(1)

    await manager.start(owner as never, input)
    await settle()
    controller.complete({ status: 'timeout', output: '', error: 'timeout' })
    await waitFor(() => manager.activeCount() === 0)

    expect(owner.sent.at(-1)?.payload.event).toEqual({ type: 'failed', error: 'The local agent request timed out.' })
  })

  it('uses a manager watchdog when result or event streams hang', async () => {
    vi.useFakeTimers()
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared({ timeoutMs: 1 })) }, runtimeWithBackend({
      execute: vi.fn(async () => ({
        events: neverEvents(),
        result: new Promise<AgentResult>(() => {})
      }))
    }))
    const owner = new FakeWebContents(1)

    await manager.start(owner as never, input)
    await vi.advanceTimersByTimeAsync(10_000)
    await waitFor(() => manager.activeCount() === 0)

    expect(owner.sent.at(-1)?.payload.event).toEqual({ type: 'failed', error: 'The local agent request timed out.' })
  })

  it('can complete from session.result without waiting for events to close and ignores late events', async () => {
    let emitLate!: (event: AgentEvent) => void
    const session: AgentSession = {
      events: {
        [Symbol.asyncIterator]() {
          return {
            next: () => new Promise<IteratorResult<AgentEvent>>((resolve) => {
              emitLate = (event) => resolve({ value: event, done: false })
            }),
            return: () => Promise.resolve({ value: undefined, done: true })
          }
        }
      },
      result: Promise.resolve({ status: 'completed', output: 'done' })
    }
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async () => session)
    }))
    const owner = new FakeWebContents(1)

    await manager.start(owner as never, input)
    await waitFor(() => owner.sent.some((entry) => entry.payload.event.type === 'completed'))
    emitLate({ type: 'text', content: 'late' })
    await settle()

    expect(owner.sent.map((entry) => entry.payload.event.type)).toEqual(['completed'])
  })

  it('fails when events throw even if the result would resolve later', async () => {
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async () => ({
        events: throwingEvents(new Error('api_key=leaked-value C:\\Users\\OtherUser\\file.txt')),
        result: new Promise<AgentResult>((resolve) => setTimeout(() => resolve({ status: 'completed', output: 'done' }), 100))
      }))
    }))
    const owner = new FakeWebContents(1)

    await manager.start(owner as never, input)
    await waitFor(() => owner.sent.some((entry) => entry.payload.event.type === 'failed'))

    expect(owner.sent.at(-1)?.payload.event).toEqual({ type: 'failed', error: '[redacted] [redacted-path]' })
  })

  it('aborts and cleans up when sending to the owner fails', async () => {
    let signal: AbortSignal | undefined
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async (_request, options) => {
        signal = options.signal
        const controller = createAgentSession()
        controller.emit({ type: 'text', content: 'queued' })
        return controller.session
      })
    }))
    const owner = new FakeWebContents(1)
    owner.throwOnSend = true

    await manager.start(owner as never, input)
    await waitFor(() => signal?.aborted === true)
    await waitFor(() => manager.activeCount() === 0)

    expect(owner.sent).toEqual([])
  })

  it('makes dispose idempotent, aborts active requests, and rejects future starts', async () => {
    let signal: AbortSignal | undefined
    const manager = new AgentSessionManager({ prepareAsk: vi.fn(async () => prepared()) }, runtimeWithBackend({
      execute: vi.fn(async (_request, options) => {
        signal = options.signal
        return { events: neverEvents(), result: new Promise<AgentResult>(() => {}) }
      })
    }))

    await manager.start(new FakeWebContents(1) as never, input)
    await settle()
    await manager.dispose()
    await manager.dispose()

    expect(signal?.aborted).toBe(true)
    expect(manager.activeCount()).toBe(0)
    await expect(manager.start(new FakeWebContents(2) as never, input)).rejects.toMatchObject({ code: 'DISPOSED' })
  })
})

function runtimeWithBackend(backend: LocalAgentBackend): LocalAgentRuntime {
  const runtime = new LocalAgentRuntime()
  runtime.register('claude-code', backend)
  runtime.register('codex', backend)
  return runtime
}

async function settle(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let index = 0; index < 50; index += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  throw new Error('condition was not met')
}

class FakeWebContents extends EventEmitter {
  sent: Array<{ channel: string; payload: { requestId: string; event: { type: string } } }> = []
  private destroyed = false
  throwOnSend = false

  constructor(readonly id: number) {
    super()
  }

  send(channel: string, payload: { requestId: string; event: { type: string } }): void {
    if (this.throwOnSend) throw new Error('send failed')
    this.sent.push({ channel, payload })
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  override emit(eventName: string | symbol, ...args: unknown[]): boolean {
    if (eventName === 'destroyed') this.destroyed = true
    return super.emit(eventName, ...args)
  }
}

function neverEvents(): AsyncIterable<AgentEvent> {
  return {
    [Symbol.asyncIterator]() {
      return {
        next: () => new Promise<IteratorResult<AgentEvent>>(() => {}),
        return: () => Promise.resolve({ value: undefined, done: true })
      }
    }
  }
}

function throwingEvents(error: unknown): AsyncIterable<AgentEvent> {
  return {
    [Symbol.asyncIterator]() {
      return {
        next: () => Promise.reject(error),
        return: () => Promise.resolve({ value: undefined, done: true })
      }
    }
  }
}
