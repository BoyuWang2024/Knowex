import { describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../../shared/contracts/channels'

const captured = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())

vi.mock('./trusted-ipc-sender', () => ({
  registerTrustedHandler: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
    captured.set(channel, handler)
  })
}))

vi.mock('../help/user-guide-service', () => ({
  UserGuideService: class {
    getUserGuide = vi.fn(async () => '# guide')
  },
  showAboutDialog: vi.fn()
}))

const { registerHelpHandlers } = await import('./register-help-handlers')

describe('registerHelpHandlers', () => {
  it('registers narrow Help handlers and rejects path-like language input', async () => {
    const service = { getUserGuide: vi.fn(async () => '# guide') }
    registerHelpHandlers(service as never)

    expect(captured.has(IPC_CHANNELS.helpGetUserGuide)).toBe(true)
    await expect(captured.get(IPC_CHANNELS.helpGetUserGuide)?.({} as never, { language: 'zh-CN' })).resolves.toBe('# guide')
    expect(() => captured.get(IPC_CHANNELS.helpGetUserGuide)?.({} as never, { language: '../secret' })).toThrow()
    expect(() => captured.get(IPC_CHANNELS.helpGetUserGuide)?.({} as never, { language: 'C:\\secret.md' })).toThrow()
    expect(service.getUserGuide).toHaveBeenCalledWith('zh-CN')
  })
})
