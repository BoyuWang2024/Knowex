import { describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../../shared/contracts/channels'

const captured = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())

vi.mock('./trusted-ipc-sender', () => ({
  registerTrustedHandler: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
    captured.set(channel, handler)
  })
}))

const { registerAgentHandlers } = await import('./register-agent-handlers')

describe('registerAgentHandlers', () => {
  it('registers trusted start/cancel handlers and validates renderer input', async () => {
    const services = {
      agentSessions: {
        start: vi.fn(async () => ({ requestId: crypto.randomUUID() })),
        cancel: vi.fn(() => ({ cancelled: true }))
      }
    }
    registerAgentHandlers(services as never)

    expect(captured.has(IPC_CHANNELS.aiAgentStart)).toBe(true)
    expect(captured.has(IPC_CHANNELS.aiAgentCancel)).toBe(true)
    await expect(captured.get(IPC_CHANNELS.aiAgentStart)?.({ sender: 'owner' } as never, { regionId: 'r1', question: 'Q', history: [] })).resolves.toHaveProperty('requestId')
    expect(() => captured.get(IPC_CHANNELS.aiAgentCancel)?.({ sender: 'owner' } as never, { requestId: 'not-a-uuid' })).toThrow()
    expect(services.agentSessions.start).toHaveBeenCalledWith('owner', expect.objectContaining({ question: 'Q' }))
  })
})
