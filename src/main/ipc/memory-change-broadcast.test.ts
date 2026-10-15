/** Real broadcaster routing with synthetic windows: no content payloads and no
 * events to embedded/external pages, destroyed windows, or unsubscribed owners. */
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryChangeEvents } from '../memory/memory-change-events'
import { IPC_CHANNELS } from '../../shared/contracts/channels'

const windows = vi.hoisted(() => ({ current: [] as unknown[] }))
vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => windows.current } }))
const { registerMemoryChangeBroadcast } = await import('./memory-change-broadcast')

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

it('routes coalesced changes only to live trusted app windows and isolates a closed sender', async () => {
  vi.useFakeTimers()
  vi.stubEnv('ELECTRON_RENDERER_URL', '')
  const makeWindow = (url: string, destroyed = false) => ({ isDestroyed: () => destroyed, webContents: { isDestroyed: () => false, getURL: () => url, send: vi.fn() } })
  const first = makeWindow('file:///app/out/renderer/index.html')
  const second = makeWindow('file:///app/out/renderer/index.html')
  const external = makeWindow('https://www.youtube.com/embed/fixture')
  const closed = makeWindow('file:///app/out/renderer/index.html', true)
  first.webContents.send.mockImplementation(() => { throw new Error('closed during delivery') })
  windows.current = [first, external, closed, second]
  const events = new MemoryChangeEvents()
  const stop = registerMemoryChangeBroadcast(events)
  events.publish('memory'); events.publish('activity'); events.publish('activity')
  await vi.advanceTimersByTimeAsync(50)
  expect(second.webContents.send.mock.calls).toEqual([[IPC_CHANNELS.memoryChanged], [IPC_CHANNELS.memoryActivityChanged]])
  expect(external.webContents.send).not.toHaveBeenCalled()
  expect(closed.webContents.send).not.toHaveBeenCalled()
  stop(); events.publish('memory')
  await vi.advanceTimersByTimeAsync(50)
  expect(second.webContents.send).toHaveBeenCalledTimes(2)
  events.dispose()
})
