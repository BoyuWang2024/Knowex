import type { AgentExecOptions, AgentRequest, AgentSession } from './agent-types'

export interface LocalAgentBackend {
  execute(request: AgentRequest, options: AgentExecOptions): Promise<AgentSession>
}
