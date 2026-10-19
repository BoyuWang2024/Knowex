/** Trusted desktop chrome commands. Document windows are created by the main
 * lifecycle factory, never from renderer-supplied URLs or BrowserWindow options. */
import { BrowserWindow, screen } from 'electron'
import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import { registerTrustedHandler } from './trusted-ipc-sender'
import type { AppServices } from '../app-services'

export function registerWindowHandlers(services: AppServices, openDocument: (id: string) => BrowserWindow): void {
  registerTrustedHandler(IPC_CHANNELS.windowControl, (event, input: unknown) => {
    const command = z.enum(['minimize', 'maximize', 'close']).parse(input)
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) throw new Error('Window unavailable')
    if (command === 'minimize') window.minimize()
    if (command === 'maximize') { if (window.isMaximized()) window.unmaximize(); else window.maximize() }
    if (command === 'close') window.close()
  })
  registerTrustedHandler(IPC_CHANNELS.windowDocument, async (event, value: unknown) => {
    const { documentId: id, onlyIfOutside } = z.object({ documentId: z.string().min(1), onlyIfOutside: z.boolean().optional() }).strict().parse(value)
    if (onlyIfOutside) {
      const source = BrowserWindow.fromWebContents(event.sender)
      if (!source) return false
      const bounds = source.getBounds()
      const point = screen.getCursorScreenPoint()
      if (point.x >= bounds.x && point.x < bounds.x + bounds.width && point.y >= bounds.y && point.y < bounds.y + bounds.height) return false
    }
    // Resolve through the document service first; a missing source must not remove
    // the working tab or produce an apparently successful empty document window.
    await services.documents.openRecent(id)
    const window = openDocument(id)
    await new Promise<void>((resolve, reject) => {
      window.once('closed', () => reject(new Error('Window closed before loading')))
      window.webContents.once('did-finish-load', () => resolve())
      window.webContents.once('did-fail-load', (_, code, description) => reject(new Error(`${description} (${code})`)))
    })
    return true
  })
}
