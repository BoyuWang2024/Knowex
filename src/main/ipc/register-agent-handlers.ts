import { agentCancelInputSchema, agentStartInputSchema } from '../../shared/contracts/schemas/agent'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AppServices } from '../app-services'
import { registerTrustedHandler } from './trusted-ipc-sender'

export function registerAgentHandlers({ agentSessions }: AppServices): void {
  registerTrustedHandler(IPC_CHANNELS.aiAgentStart, (event, input: unknown) => agentSessions.start(event.sender, agentStartInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.aiAgentCancel, (event, input: unknown) => {
    const { requestId } = agentCancelInputSchema.parse(input)
    return agentSessions.cancel(event.sender, requestId)
  })
}
