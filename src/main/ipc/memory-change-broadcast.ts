/** Broadcast invalidations only to trusted app windows. Embedded video/web
 * contents never receive Memory events, and closed windows cannot break saves. */
import { BrowserWindow } from 'electron'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { MemoryChangeEvents } from '../memory/memory-change-events'
import { isTrustedRendererUrl } from './trusted-ipc-sender'

export function registerMemoryChangeBroadcast(events: MemoryChangeEvents): () => void {
  return events.subscribe(kind => {
    const channel = kind === 'memory' ? IPC_CHANNELS.memoryChanged : IPC_CHANNELS.memoryActivityChanged
    for (const window of BrowserWindow.getAllWindows()) {
      try {
        if (!window.isDestroyed() && !window.webContents.isDestroyed() && isTrustedRendererUrl(window.webContents.getURL())) window.webContents.send(channel)
      } catch { /* A window may close between validation and send. */ }
    }
  })
}
