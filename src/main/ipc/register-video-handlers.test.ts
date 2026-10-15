/** Video IPC binds preparation, cancellation and domain hooks inside the shared
 * manager; no pending completion is registered before preparation is accepted. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AgentSessionLifecycleHooks } from '../agent/ipc/agent-session-manager'

const captured = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())
const picker = vi.hoisted(() => ({ showOpenDialog: vi.fn(), owner: { id: 1 } }))
vi.mock('electron', () => ({ BrowserWindow: { fromWebContents: () => picker.owner }, dialog: { showOpenDialog: picker.showOpenDialog } }))
vi.mock('./trusted-ipc-sender', () => ({ registerTrustedHandler: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => { captured.set(channel, handler) }) }))
const { registerVideoHandlers } = await import('./register-video-handlers')

describe('registerVideoHandlers', () => {
  beforeEach(() => { captured.clear(); picker.showOpenDialog.mockReset() })
  it('pins the workspace before the local picker opens and passes it to the service', async () => {
    let selected = 'workspace-a'
    const repository = { ensureWorkspace: vi.fn(async () => selected) }
    const video = { openLocal: vi.fn(async () => ({ videoId: 'local-fixture' })) }
    picker.showOpenDialog.mockImplementation(async () => { selected = 'workspace-b'; return { canceled: false, filePaths: ['fixture.mp4'] } })
    registerVideoHandlers({ video, repository, agentSessions: {} } as never)
    await expect(captured.get(IPC_CHANNELS.videoOpenLocal)!({ sender: { id: 7 } })).resolves.toMatchObject({ videoId: 'local-fixture' })
    expect(picker.showOpenDialog).toHaveBeenCalledWith(picker.owner, expect.objectContaining({ properties: ['openFile'] }))
    expect(video.openLocal).toHaveBeenCalledExactlyOnceWith('fixture.mp4', 'workspace-a')
  })

  it('does not register a file after cancelling the local picker', async () => {
    const video = { openLocal: vi.fn() }, repository = { ensureWorkspace: vi.fn(async () => 'workspace-a') }
    picker.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    registerVideoHandlers({ video, repository, agentSessions: {} } as never)
    await expect(captured.get(IPC_CHANNELS.videoOpenLocal)!({ sender: { id: 7 } })).resolves.toBeNull()
    expect(video.openLocal).not.toHaveBeenCalled()
  })
  it('passes the provisional id and deferred preparation to the manager, registering only accepted context', async () => {
    const prepared = { workspacePath: 'D:\\fixture-workspace', connection: { transport: 'codex-cli' }, request: { messages: [], images: [] } }
    let lifecycle: AgentSessionLifecycleHooks | undefined
    const video = { prepareAgentAsk: vi.fn(async () => prepared), registerPendingAgentAsk: vi.fn(), discardAgentAsk: vi.fn(), recordAgentCompletion: vi.fn() }
    const requestId = crypto.randomUUID()
    const owner = { id: 7 }
    const startWithPreparation = vi.fn(async (sender, prepare, options) => {
      expect(sender).toBe(owner); expect(options.requestId).toBe(requestId)
      expect(video.prepareAgentAsk).not.toHaveBeenCalled()
      expect(video.registerPendingAgentAsk).not.toHaveBeenCalled()
      lifecycle = options.hooks(await prepare())
      lifecycle!.onStarted!(requestId)
      return { requestId }
    })
    registerVideoHandlers({ video, agentSessions: { startWithPreparation } } as never)
    const input = { requestId, videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 1, history: [] }
    await expect(captured.get(IPC_CHANNELS.videoAgentAskStart)!({ sender: owner }, input)).resolves.toEqual({ requestId })
    expect(video.prepareAgentAsk).toHaveBeenCalledWith(input)
    expect(video.registerPendingAgentAsk).toHaveBeenCalledWith(requestId, owner.id, prepared)
    lifecycle!.onTerminal!(requestId, { type: 'completed', output: 'Host terminal answer.' }, true)
    expect(video.recordAgentCompletion).toHaveBeenCalledExactlyOnceWith(requestId, 'Host terminal answer.')
    lifecycle!.onTerminal!(requestId, { type: 'cancelled' }, true)
    lifecycle!.onTerminal!('undelivered', { type: 'completed', output: 'A' }, false)
    expect(video.discardAgentAsk.mock.calls).toEqual([[requestId], ['undelivered']])
  })

  it('rejects malformed provisional ids before preparing or starting a session', async () => {
    const video = { prepareAgentAsk: vi.fn() }, agentSessions = { startWithPreparation: vi.fn() }
    registerVideoHandlers({ video, agentSessions } as never)
    await expect(captured.get(IPC_CHANNELS.videoAgentAskStart)!({ sender: { id: 7 } }, { requestId: 'invalid', videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 1, history: [] })).rejects.toThrow()
    expect(video.prepareAgentAsk).not.toHaveBeenCalled(); expect(agentSessions.startWithPreparation).not.toHaveBeenCalled()
  })

  it('passes finalization to VideoService with the actual renderer owner', async () => {
    const video = { completeAgentAsk: vi.fn(async () => ({ answer: 'A', item: { id: 'vk-1' } })) }
    registerVideoHandlers({ video, agentSessions: {} } as never)
    const input = { requestId: crypto.randomUUID(), answer: 'A' }
    await expect(captured.get(IPC_CHANNELS.videoAgentAskComplete)!({ sender: { id: 7 } }, input)).resolves.toMatchObject({ answer: 'A' })
    expect(video.completeAgentAsk).toHaveBeenCalledExactlyOnceWith(input, 7)
  })
})
