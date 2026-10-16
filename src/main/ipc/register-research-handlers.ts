/** Research IPC shares trusted sender checks and bounded request schemas. */
import type { AppServices } from '../app-services'
import { cancelAIRequestInputSchema } from '../../shared/contracts/ipc'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import { researchSearchInputSchema } from '../../shared/contracts/schemas/research'
import { registerTrustedHandler } from './trusted-ipc-sender'
export function registerResearchHandlers({ research }: AppServices): void {
  registerTrustedHandler(IPC_CHANNELS.researchSearch, (_, input: unknown) => research.search(researchSearchInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.researchCancel, (_, input: unknown) => research.cancel(cancelAIRequestInputSchema.parse(input).requestId))
}
