import { describe, expect, it } from 'vitest'
import { createAgentSession } from './agent-session'

describe('AgentSession', () => {
  it('delivers ordered events and final result concurrently', async () => {
    const controller = createAgentSession()
    const seen: string[] = []
    const drain = (async () => {
      for await (const event of controller.session.events) {
        if (event.type === 'text') seen.push(event.content)
      }
    })()

    controller.emit({ type: 'text', content: 'a' })
    controller.emit({ type: 'text', content: 'b' })
    controller.complete({ status: 'completed', output: 'ab' })

    await drain
    await expect(controller.session.result).resolves.toEqual({ status: 'completed', output: 'ab' })
    expect(seen).toEqual(['a', 'b'])
  })

  it('closes consumers and keeps the event buffer bounded', async () => {
    const controller = createAgentSession(2)
    controller.emit({ type: 'text', content: 'a' })
    controller.emit({ type: 'text', content: 'b' })
    controller.emit({ type: 'text', content: 'c' })
    controller.closeEvents()

    const seen: string[] = []
    for await (const event of controller.session.events) {
      if (event.type === 'text') seen.push(event.content)
    }

    expect(seen).toEqual(['b', 'c'])
  })

  it('lets an event consumer stop without rejecting the result', async () => {
    const controller = createAgentSession()
    controller.emit({ type: 'status', status: 'started' })
    const iterator = controller.session.events[Symbol.asyncIterator]()

    await expect(iterator.next()).resolves.toMatchObject({ done: false })
    await expect(iterator.return?.()).resolves.toMatchObject({ done: true })
    controller.complete({ status: 'completed', output: 'done' })

    await expect(controller.session.result).resolves.toMatchObject({ output: 'done' })
  })

  it('enforces single-consumer event stream semantics', () => {
    const controller = createAgentSession()

    controller.session.events[Symbol.asyncIterator]()

    expect(() => controller.session.events[Symbol.asyncIterator]()).toThrow('single-consumer')
    controller.complete({ status: 'completed', output: 'done' })
  })
})
