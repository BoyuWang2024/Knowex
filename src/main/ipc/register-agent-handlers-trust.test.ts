import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../../shared/contracts/channels'

const electronMock = vi.hoisted(() => ({
  windowForSender: undefined as undefined | { webContents: unknown },
  ipcMain: { handle: vi.fn() },
  BrowserWindow: {
    fromWebContents: vi.fn((sender: unknown) => electronMock.windowForSender && electronMock.windowForSender.webContents === sender ? electronMock.windowForSender : null)
  }
}))

vi.mock('electron', () => ({
  BrowserWindow: electronMock.BrowserWindow,
  ipcMain: electronMock.ipcMain
}))

const { registerAgentHandlers } = await import('./register-agent-handlers')

describe('registerAgentHandlers trusted sender boundary', () => {
  beforeEach(() => {
    electronMock.windowForSender = undefined
    electronMock.ipcMain.handle.mockClear()
  })

  it('rejects untrusted start and cancel senders through the shared trusted handler', async () => {
    registerAgentHandlers({
      agentSessions: {
        start: vi.fn(),
        cancel: vi.fn()
      }
    } as never)
    const handlers = new Map(electronMock.ipcMain.handle.mock.calls.map(([channel, handler]) => [channel, handler as (...args: unknown[]) => unknown]))
    const sender = { id: 1, getURL: () => 'https://evil.example' }
    const untrustedEvent = { sender, senderFrame: { url: 'https://evil.example' } }

    await expect(handlers.get(IPC_CHANNELS.aiAgentStart)?.(untrustedEvent, { regionId: 'r1', question: 'Q', history: [] })).rejects.toThrow('not trusted')
    await expect(handlers.get(IPC_CHANNELS.aiAgentCancel)?.(untrustedEvent, { requestId: crypto.randomUUID() })).rejects.toThrow('not trusted')
  })
})
