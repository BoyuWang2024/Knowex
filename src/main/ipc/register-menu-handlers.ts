/** Opens the four installed native menus from the merged renderer header.
 * Reuses their existing roles and accelerators after trusted-sender validation. */
import { BrowserWindow, Menu } from 'electron'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import { openMenuInputSchema } from '../../shared/contracts/schemas/menu'
import { registerTrustedHandler } from './trusted-ipc-sender'

export function registerMenuHandlers(): void {
  registerTrustedHandler(IPC_CHANNELS.menuOpen, (event, input: unknown) => {
    const request = openMenuInputSchema.parse(input)
    const window = BrowserWindow.fromWebContents(event.sender)
    const submenu = Menu.getApplicationMenu()?.getMenuItemById(request.group)?.submenu
    if (!window || window.isDestroyed() || !submenu) throw new Error('Application menu is unavailable.')
    const [width, height] = window.getContentSize()
    return new Promise<void>(resolve => submenu.popup({ window, x: Math.min(request.x, width), y: Math.min(request.y, height), callback: resolve }))
  })
}
