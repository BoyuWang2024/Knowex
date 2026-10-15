import { describe, expect, it } from 'vitest'
import { agentCancelInputSchema, agentIPCEventSchema, agentStartInputSchema } from './agent'

describe('Agent IPC schemas', () => {
  it('accepts only a provisional UUID while excluding renderer-provided process controls', () => {
    expect(() => agentStartInputSchema.parse({ regionId: 'r1', question: 'Q', history: [], requestId: 'renderer-id' })).toThrow()
    const requestId = crypto.randomUUID()
    const parsed = agentStartInputSchema.parse({
      regionId: 'r1',
      question: 'Q',
      history: [],
      requestId,
      ownerWebContentsId: 123,
      sessionId: 'session-from-renderer',
      executablePath: 'C:\\Tools\\codex.exe',
      argv: ['--danger'],
      cwd: 'D:\\repo',
      env: { SECRET: 'x' },
      sandbox: 'danger-full-access',
      approvalPolicy: 'never',
      appServer: true
    })

    expect(parsed.requestId).toBe(requestId)
    expect(parsed).not.toHaveProperty('ownerWebContentsId')
    expect(parsed).not.toHaveProperty('sessionId')
    expect(parsed).not.toHaveProperty('executablePath')
    expect(parsed).not.toHaveProperty('argv')
    expect(parsed).not.toHaveProperty('cwd')
    expect(parsed).not.toHaveProperty('env')
    expect(parsed).not.toHaveProperty('sandbox')
    expect(parsed).not.toHaveProperty('approvalPolicy')
    expect(parsed).not.toHaveProperty('appServer')
  })

  it('validates cancel ids and normalized terminal events', () => {
    expect(() => agentCancelInputSchema.parse({ requestId: 'not-a-uuid' })).toThrow()
    expect(() => agentIPCEventSchema.parse({ requestId: crypto.randomUUID(), event: { type: 'completed', output: 'done' } })).not.toThrow()
    expect(() => agentIPCEventSchema.parse({ requestId: crypto.randomUUID(), event: { type: 'unknown', raw: {} } })).toThrow()
    expect(() => agentIPCEventSchema.parse({ requestId: crypto.randomUUID(), event: { type: 'text', content: 'x'.repeat(70_000) } })).toThrow()
  })
})
