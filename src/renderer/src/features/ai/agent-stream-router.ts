import type { AgentIPCEvent } from '@shared/contracts/ipc'
import type { AITransport } from '@shared/domain/models'

const MAX_EARLY_BUFFERED_AGENT_EVENTS = 128

export function isLocalAgentStreamingTransport(transport: AITransport | undefined): boolean {
  return transport === 'codex-cli' || transport === 'claude-code-cli'
}

export function finalAgentAnswer(completedOutput: string, streamedText: string): string {
  return completedOutput || streamedText
}

interface BufferedAgentEventRouterOptions {
  onText(delta: string): void
  onCompleted(output: string): void
  onCancelled(): void
  onFailed(error: string): void
}

export interface BufferedAgentEventRouter {
  accept(event: AgentIPCEvent): void
  bind(requestId: string): void
  close(): void
}

interface BufferedAgentStreamOptions<TStarted extends { requestId: string }> {
  router: BufferedAgentEventRouter
  subscribe(listener: (event: AgentIPCEvent) => void): () => void
  start(): Promise<TStarted>
}

export interface BufferedAgentStream<TStarted extends { requestId: string }> {
  started: Promise<TStarted>
  unsubscribe(): void
}

export function startBufferedAgentStream<TStarted extends { requestId: string }>(options: BufferedAgentStreamOptions<TStarted>): BufferedAgentStream<TStarted> {
  const unsubscribeRaw = options.subscribe((event) => options.router.accept(event))
  let unsubscribed = false
  const unsubscribe = (): void => {
    if (unsubscribed) return
    unsubscribed = true
    unsubscribeRaw()
  }
  return {
    unsubscribe,
    started: options.start().catch((error) => {
      options.router.close()
      unsubscribe()
      throw error
    })
  }
}

export function createBufferedAgentEventRouter(options: BufferedAgentEventRouterOptions): BufferedAgentEventRouter {
  let requestId: string | undefined
  let closed = false
  const buffered: AgentIPCEvent[] = []

  const dispatch = (payload: AgentIPCEvent): void => {
    if (closed || payload.requestId !== requestId) return
    const event = payload.event
    if (event.type === 'text') {
      options.onText(event.content)
      return
    }
    if (event.type === 'completed') {
      closed = true
      options.onCompleted(event.output)
      return
    }
    if (event.type === 'cancelled') {
      closed = true
      options.onCancelled()
      return
    }
    if (event.type === 'failed') {
      closed = true
      options.onFailed(event.error)
    }
  }

  return {
    accept(event) {
      if (closed) return
      if (!requestId) {
        if (buffered.length >= MAX_EARLY_BUFFERED_AGENT_EVENTS) buffered.shift()
        buffered.push(event)
        return
      }
      dispatch(event)
    },
    bind(nextRequestId) {
      if (closed) return
      requestId = nextRequestId
      const pending = buffered.splice(0)
      for (const event of pending) dispatch(event)
    },
    close() {
      closed = true
      buffered.length = 0
    }
  }
}
