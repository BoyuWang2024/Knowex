/** Owns renderer-scoped agent requests and terminal receipts. Preparation freezes
 * connection/model/effort; cancellation cannot affect another sender's request. */
import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import type { AgentIPCEvent, AgentStartInput } from '../../../shared/contracts/schemas/agent'
import { IPC_CHANNELS } from '../../../shared/contracts/channels'
import type { StoredAIConnection } from '../../storage/config-store'
import type { AIRequest } from '../../ai/ai-types'
import type { PreparedAIAsk } from '../../ai/ai-service'
import { normalizeAIRequestTimeoutMs, waitForRequest } from '../../ai/request-lifecycle'
import { AIError } from '../../ai/ai-errors'
import { serializeCliPrompt } from '../../ai/cli-prompt-serializer'
import { LocalAgentRuntime } from '../runtime/local-agent-runtime'
import type { AgentEvent, AgentResult } from '../core/agent-types'

const MAX_ACTIVE_LOCAL_AGENT_REQUESTS = 4
const MAX_NON_TERMINAL_QUEUE = 128
const FLUSH_DELAY_MS = 25
const TEXT_LIMIT = 64_000
const TOOL_LIMIT = 500
const FINAL_OUTPUT_LIMIT = 1_000_000
const ITERATOR_CLOSE_TIMEOUT_MS = 100

export interface AgentAskPreparer {
  prepareAsk(input: AgentStartInput): Promise<PreparedAIAsk>
}

interface ActiveAgentRequest {
  requestId: string
  ownerWebContentsId: number
  owner: WebContents
  controller: AbortController
  startedAt: number
  queue: AgentIPCEvent[]
  done: Promise<void>
  terminalSent: boolean
  flushTimer?: NodeJS.Timeout
  onDestroyed: () => void
  onTerminal?: (requestId: string, event: AgentIPCEvent['event'], delivered: boolean) => void
}

export interface AgentSessionLifecycleHooks {
  onStarted?(requestId: string): void
  onTerminal?(requestId: string, event: AgentIPCEvent['event'], delivered: boolean): void
}

export class AgentSessionManager {
  private readonly active = new Map<string, ActiveAgentRequest>()
  private readonly preparing = new Map<string, { ownerWebContentsId: number; controller: AbortController; done: Promise<void> }>()
  private pendingStarts = 0
  private disposed = false

  constructor(
    private readonly preparer: AgentAskPreparer,
    private readonly runtime: LocalAgentRuntime,
    private readonly limit = MAX_ACTIVE_LOCAL_AGENT_REQUESTS
  ) {}

  async start(owner: WebContents, input: AgentStartInput): Promise<{ requestId: string }> {
    return this.startWithPreparation(owner, () => this.preparer.prepareAsk(input), { requestId: input.requestId })
  }

  /** Domain preparation runs inside the same ownership, cancellation, timeout
   * and concurrency boundary as execution. Hooks are built only after it wins. */
  async startWithPreparation<T extends PreparedAIAsk>(owner: WebContents, prepare: () => Promise<T>, options: { requestId?: string; hooks?(prepared: T): AgentSessionLifecycleHooks } = {}): Promise<{ requestId: string }> {
    this.reserveStartSlot()
    const requestId = options.requestId ?? randomUUID()
    const controller = new AbortController()
    const startedAt = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    let settled!: () => void
    const done = new Promise<void>(resolve => { settled = resolve })
    const onDestroyed = (): void => controller.abort(new AIError('REQUEST_CANCELLED', 'The renderer was destroyed.'))
    try {
      if (this.active.has(requestId) || this.preparing.has(requestId)) throw new AgentSessionManagerError('BUSY', 'A request with this id is already running.')
      if (owner.isDestroyed()) throw new AgentSessionManagerError('START_FAILED', 'The renderer is no longer available.')
      this.preparing.set(requestId, { ownerWebContentsId: owner.id, controller, done })
      owner.once('destroyed', onDestroyed)
      timer = setTimeout(() => controller.abort(new AIError('TIMEOUT', 'The local agent request timed out during preparation.')), normalizeAIRequestTimeoutMs(undefined))
      timer.unref?.()
      const prepared = await waitForRequest(prepare(), controller.signal)
      controller.signal.throwIfAborted()
      if (Date.now() - startedAt >= normalizeAIRequestTimeoutMs(prepared.connection.timeoutMs)) throw new AIError('TIMEOUT', 'The local agent request timed out during preparation.')
      return this.startPreparedAfterSlotReserved(owner, prepared, options.hooks?.(prepared), { requestId, controller, startedAt })
    } finally {
      clearTimeout(timer)
      owner.removeListener('destroyed', onDestroyed)
      if (this.preparing.get(requestId)?.controller === controller) this.preparing.delete(requestId)
      this.pendingStarts -= 1
      settled()
    }
  }

  async startPrepared(owner: WebContents, prepared: PreparedAIAsk, hooks?: AgentSessionLifecycleHooks): Promise<{ requestId: string }> {
    this.reserveStartSlot()
    try {
      return this.startPreparedAfterSlotReserved(owner, prepared, hooks)
    } finally {
      this.pendingStarts -= 1
    }
  }

  cancel(owner: WebContents, requestId: string): { cancelled: boolean } {
    const active = this.active.get(requestId) ?? this.preparing.get(requestId)
    if (!active || active.ownerWebContentsId !== owner.id) return { cancelled: false }
    active.controller.abort(new AIError('REQUEST_CANCELLED', 'The streaming agent request was cancelled.'))
    return { cancelled: true }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    const active = [...this.active.values()]
    const pending = [...this.preparing.values()]
    for (const request of [...active, ...pending]) request.controller.abort(new AIError('REQUEST_CANCELLED', 'Knowex is shutting down.'))
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        Promise.allSettled([...active, ...pending].map(request => request.done)),
        new Promise(resolve => { timer = setTimeout(resolve, 2_000) })
      ])
    } finally { clearTimeout(timer) }
    for (const request of active) this.cleanup(request)
  }

  activeCount(): number {
    return this.active.size + this.preparing.size
  }

  private async run(active: ActiveAgentRequest, prepared: PreparedAIAsk): Promise<void> {
    let timeout: NodeJS.Timeout | undefined
    let timedOut = false
    let removeAbortListener = (): void => {}
    let iterator: AsyncIterator<AgentEvent> | undefined
    let eventsDone: Promise<void> | undefined

    const timeoutPromise = new Promise<never>((_, reject) => {
      const onTimeout = (): void => {
        timedOut = true
        active.controller.abort(new AIError('TIMEOUT', 'The local agent request timed out.'))
        reject(new AIError('TIMEOUT', 'The local agent request timed out.'))
      }
      const remaining = normalizeAIRequestTimeoutMs(prepared.connection.timeoutMs) - (Date.now() - active.startedAt)
      if (remaining <= 0) onTimeout()
      else { timeout = setTimeout(onTimeout, remaining); timeout.unref?.() }
    })
    const abortPromise = new Promise<never>((_, reject) => {
      const onAbort = (): void => reject(active.controller.signal.reason ?? new AIError('REQUEST_CANCELLED', 'The streaming agent request was cancelled.'))
      if (active.controller.signal.aborted) {
        onAbort()
        return
      }
      active.controller.signal.addEventListener('abort', onAbort, { once: true })
      removeAbortListener = () => active.controller.signal.removeEventListener('abort', onAbort)
    })
    // Observe both branches even when a pre-expired budget prevents execute().
    void timeoutPromise.catch(() => undefined)
    void abortPromise.catch(() => undefined)

    try {
      active.controller.signal.throwIfAborted()
      const session = await Promise.race([this.runtime.execute(backendIdForTransport(prepared.connection.transport), {
        provider: prepared.connection.provider,
        executablePath: prepared.connection.executablePath ?? '',
        model: prepared.connection.model,
        reasoningEffort: prepared.connection.reasoningEffort,
        timeoutMs: prepared.connection.timeoutMs,
        images: prepared.request.images,
        instructionOnly: prepared.request.instructionOnly,
        prompt: serializeCliPrompt(prepared.request)
      }, { signal: active.controller.signal }), timeoutPromise, abortPromise])
      iterator = session.events[Symbol.asyncIterator]()
      eventsDone = this.consumeEvents(active, iterator)
      const eventFailure = eventsDone.then(
        () => new Promise<never>(() => {}),
        (error) => Promise.reject(error)
      )
      void session.result.catch(() => undefined)
      const result = await Promise.race([session.result, eventFailure, timeoutPromise, abortPromise])
      this.sendTerminal(active, toTerminalIPCEvent(active.requestId, result))
    } catch (error) {
      const isTimeout = timedOut || error instanceof AIError && error.code === 'TIMEOUT'
      this.sendTerminal(active, {
        requestId: active.requestId,
        event: active.controller.signal.aborted && !isTimeout ? { type: 'cancelled' } : { type: 'failed', error: isTimeout ? 'The local agent request timed out.' : safeErrorMessage(error) }
      })
    } finally {
      removeAbortListener()
      if (timeout) clearTimeout(timeout)
      await closeIterator(iterator)
      void eventsDone?.catch(() => undefined)
      this.cleanup(active)
    }
  }

  private reserveStartSlot(): void {
    if (this.disposed) throw new AgentSessionManagerError('DISPOSED', 'Local agent streaming is shutting down.')
    if (this.active.size + this.pendingStarts >= this.limit) throw new AgentSessionManagerError('BUSY', 'Too many local agent requests are running.')
    this.pendingStarts += 1
  }

  private startPreparedAfterSlotReserved(owner: WebContents, prepared: PreparedAIAsk, hooks?: AgentSessionLifecycleHooks, initial?: { requestId: string; controller: AbortController; startedAt: number }): { requestId: string } {
    if (this.disposed) throw new AgentSessionManagerError('DISPOSED', 'Local agent streaming is shutting down.')
    assertLocalAgentConnection(prepared.connection)
    if (prepared.request.images.length > 0 && prepared.connection.transport !== 'codex-cli') throw new AgentSessionManagerError('UNSUPPORTED_TRANSPORT', '此本机连接尚不支持图片，请选择 Codex 或支持图片的连接。 / Image input requires Codex or another image-capable connection.')
    if (!prepared.connection.executablePath) throw new AgentSessionManagerError('NOT_CONFIGURED', 'Choose a local agent executable before starting a streaming request.')
    if (owner.isDestroyed()) throw new AgentSessionManagerError('START_FAILED', 'The renderer is no longer available.')

    const requestId = initial?.requestId ?? randomUUID()
    const controller = initial?.controller ?? new AbortController()
    const active: ActiveAgentRequest = {
      requestId,
      ownerWebContentsId: owner.id,
      owner,
      controller,
      startedAt: initial?.startedAt ?? Date.now(),
      queue: [],
      terminalSent: false,
      onDestroyed: () => {
        controller.abort(new AIError('REQUEST_CANCELLED', 'The renderer was destroyed.'))
      },
      onTerminal: hooks?.onTerminal,
      done: Promise.resolve()
    }
    owner.once('destroyed', active.onDestroyed)
    this.active.set(requestId, active)
    try { hooks?.onStarted?.(requestId) } catch (error) { this.cleanup(active); throw error }
    active.done = this.run(active, prepared)
    return { requestId }
  }

  private async consumeEvents(active: ActiveAgentRequest, iterator: AsyncIterator<AgentEvent>): Promise<void> {
    while (!active.terminalSent) {
      const next = await iterator.next()
      if (next.done) return
      this.enqueue(active, toIPCEvent(active.requestId, next.value))
    }
  }

  private enqueue(active: ActiveAgentRequest, event: AgentIPCEvent): void {
    if (active.terminalSent) return
    if (active.queue.length >= MAX_NON_TERMINAL_QUEUE) active.queue.shift()
    active.queue.push(event)
    if (!active.flushTimer) {
      active.flushTimer = setTimeout(() => this.flush(active), FLUSH_DELAY_MS)
      active.flushTimer.unref?.()
    }
  }

  private flush(active: ActiveAgentRequest): void {
    active.flushTimer = undefined
    if (active.terminalSent) {
      active.queue.length = 0
      return
    }
    const events = active.queue.splice(0)
    for (const event of events) {
      if (!this.sendIfLive(active, event)) break
    }
  }

  private sendTerminal(active: ActiveAgentRequest, event: AgentIPCEvent): void {
    if (active.terminalSent) return
    active.terminalSent = true
    if (active.flushTimer) {
      clearTimeout(active.flushTimer)
      active.flushTimer = undefined
    }
    const queued = active.queue.splice(0)
    for (const queuedEvent of queued) {
      if (!this.sendIfLive(active, queuedEvent)) {
        active.terminalSent = true
        this.notifyTerminal(active, event.event, false)
        return
      }
    }
    active.terminalSent = true
    this.notifyTerminal(active, event.event, this.sendIfLive(active, event))
  }

  private cleanup(active: ActiveAgentRequest): void {
    active.terminalSent = true
    if (active.flushTimer) clearTimeout(active.flushTimer)
    active.queue.length = 0
    active.owner.removeListener('destroyed', active.onDestroyed)
    this.active.delete(active.requestId)
  }

  private sendIfLive(active: ActiveAgentRequest, event: AgentIPCEvent): boolean {
    if (active.owner.isDestroyed()) {
      this.abortOwnerLost(active)
      return false
    }
    try {
      active.owner.send(IPC_CHANNELS.aiAgentEvent, event)
      return true
    } catch {
      this.abortOwnerLost(active)
      return false
    }
  }

  private abortOwnerLost(active: ActiveAgentRequest): void {
    if (!active.controller.signal.aborted) active.controller.abort(new AIError('REQUEST_CANCELLED', 'The renderer is no longer available.'))
  }

  private notifyTerminal(active: ActiveAgentRequest, event: AgentIPCEvent['event'], delivered: boolean): void {
    try {
      active.onTerminal?.(active.requestId, event, delivered)
    } catch {
      // Domain cleanup hooks must not interrupt agent lifecycle cleanup.
    }
  }
}

export class AgentSessionManagerError extends Error {
  constructor(readonly code: 'UNSUPPORTED_TRANSPORT' | 'NOT_CONFIGURED' | 'BUSY' | 'DISPOSED' | 'START_FAILED' | 'RUNTIME_FAILED', message: string) {
    super(message)
    this.name = 'AgentSessionManagerError'
  }
}

function assertLocalAgentConnection(connection: StoredAIConnection): void {
  if (connection.transport !== 'codex-cli' && connection.transport !== 'claude-code-cli') {
    throw new AgentSessionManagerError('UNSUPPORTED_TRANSPORT', 'Streaming agents are only available for Codex and Claude Code local connections.')
  }
}

function backendIdForTransport(transport: StoredAIConnection['transport']): string {
  if (transport === 'codex-cli') return 'codex'
  if (transport === 'claude-code-cli') return 'claude-code'
  throw new AgentSessionManagerError('UNSUPPORTED_TRANSPORT', 'Streaming agents are only available for local agent transports.')
}

function toIPCEvent(requestId: string, event: AgentEvent): AgentIPCEvent {
  if (event.type === 'text') return { requestId, event: { type: 'text', content: bounded(event.content, TEXT_LIMIT) } }
  if (event.type === 'thinking') return { requestId, event: { type: 'thinking', content: bounded(event.content, TEXT_LIMIT) } }
  if (event.type === 'status') return { requestId, event: { type: 'status', status: bounded(event.status, TOOL_LIMIT) } }
  if (event.type === 'error') return { requestId, event: { type: 'error', error: safeErrorMessage(event.error) } }
  if (event.type === 'tool-use') return { requestId, event: { type: 'tool-use', tool: bounded(redact(event.tool), TOOL_LIMIT), callId: boundedOptional(event.callId, TOOL_LIMIT), summary: 'Tool input omitted by Knowex streaming safety boundary.' } }
  if (event.type === 'tool-result') return { requestId, event: { type: 'tool-result', tool: bounded(redact(event.tool), TOOL_LIMIT), callId: boundedOptional(event.callId, TOOL_LIMIT), output: 'Tool result omitted by Knowex streaming safety boundary.' } }
  return { requestId, event: { type: 'status', status: 'usage-updated' } }
}

function toTerminalIPCEvent(requestId: string, result: AgentResult): AgentIPCEvent {
  if (result.status === 'completed') return { requestId, event: { type: 'completed', output: bounded(result.output, FINAL_OUTPUT_LIMIT), usage: result.usage } }
  if (result.status === 'cancelled') return { requestId, event: { type: 'cancelled' } }
  if (result.status === 'timeout') return { requestId, event: { type: 'failed', error: 'The local agent request timed out.' } }
  return { requestId, event: { type: 'failed', error: safeErrorMessage(result.error) } }
}

function safeErrorMessage(error: unknown): string {
  const value = typeof error === 'string' ? error : error instanceof Error ? error.message : 'The local agent request failed.'
  return bounded(redact(value), TOOL_LIMIT) || 'The local agent request failed.'
}

function boundedOptional(value: string | undefined, limit: number): string | undefined {
  return value ? bounded(redact(value), limit) : undefined
}

function bounded(value: string, limit: number): string {
  return redact(value).slice(0, limit)
}

function redact(value: string): string {
  return value
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [redacted]')
    .replace(/\b(?:api[_-]?key|token|secret|authorization)\s*[:=]\s*\S+/gi, '[redacted]')
    .replace(/[A-Za-z]:\\Users\\[^ \n\r\t"'`]+/g, '[redacted-path]')
    .replace(/\/home\/[^ \n\r\t"'`]+/g, '[redacted-path]')
    .replace(/\/Users\/[^ \n\r\t"'`]+/g, '[redacted-path]')
}

async function closeIterator(iterator: AsyncIterator<AgentEvent> | undefined): Promise<void> {
  if (!iterator?.return) return
  await Promise.race([
    iterator.return(),
    delay(ITERATOR_CLOSE_TIMEOUT_MS)
  ]).catch(() => undefined)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timeout = setTimeout(resolve, ms)
    timeout.unref?.()
  })
}
