/** Help IPC exposes bundled documentation only; renderer input is a language enum, never a path. */
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import { getUserGuideInputSchema } from '../../shared/contracts/schemas/help'
import { showAboutDialog, UserGuideService } from '../help/user-guide-service'
import { registerTrustedHandler } from './trusted-ipc-sender'

export function registerHelpHandlers(service = new UserGuideService()): void {
  registerTrustedHandler(IPC_CHANNELS.helpGetUserGuide, (_event, input: unknown) => {
    const { language } = getUserGuideInputSchema.parse(input)
    return service.getUserGuide(language)
  })
  registerTrustedHandler(IPC_CHANNELS.helpShowAbout, (event) => showAboutDialog(event.sender))
}
