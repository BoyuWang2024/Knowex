import type { AgentEvent, AgentResult, AgentSession } from './agent-types'

const DEFAULT_EVENT_BUFFER_LIMIT = 128

interface PendingNext {
  resolve(value: IteratorResult<AgentEvent>): void
  reject(error: unknown): void
}

export interface AgentSessionController {
  readonly session: AgentSession
  emit(event: AgentEvent): void
  complete(result: AgentResult): void
  fail(error: unknown): void
  closeEvents(): void
}

export function createAgentSession(bufferLimit = DEFAULT_EVENT_BUFFER_LIMIT): AgentSessionController {
  const queue: AgentEvent[] = []
  const waiters: PendingNext[] = []
  let closed = false
  let failed: unknown
  let iteratorCreated = false
  let resolveResult!: (result: AgentResult) => void
  let rejectResult!: (error: unknown) => void

  const result = new Promise<AgentResult>((resolve, reject) => {
    resolveResult = resolve
    rejectResult = reject
  })

  const iterator: AsyncIterable<AgentEvent> = {
    [Symbol.asyncIterator](): AsyncIterator<AgentEvent> {
      if (iteratorCreated) throw new Error('AgentSession.events is single-consumer only.')
      iteratorCreated = true
      return {
        next: () => {
          if (failed) return Promise.reject(failed)
          const item = queue.shift()
          if (item) return Promise.resolve({ value: item, done: false })
          if (closed) return Promise.resolve({ value: undefined, done: true })
          return new Promise<IteratorResult<AgentEvent>>((resolve, reject) => waiters.push({ resolve, reject }))
        },
        return: () => {
          closed = true
          drainWaitersDone()
          return Promise.resolve({ value: undefined, done: true })
        }
      }
    }
  }

  const closeEvents = (): void => {
    if (closed) return
    closed = true
    drainWaitersDone()
  }

  return {
    session: { events: iterator, result },
    emit(event) {
      if (closed || failed) return
      const waiter = waiters.shift()
      if (waiter) {
        waiter.resolve({ value: event, done: false })
        return
      }
      if (queue.length >= bufferLimit) queue.shift()
      queue.push(event)
    },
    complete(resultValue) {
      closeEvents()
      resolveResult(resultValue)
    },
    fail(error) {
      failed = error
      closed = true
      for (const waiter of waiters.splice(0)) waiter.reject(error)
      rejectResult(error)
    },
    closeEvents
  }

  function drainWaitersDone(): void {
    for (const waiter of waiters.splice(0)) waiter.resolve({ value: undefined, done: true })
  }
}
