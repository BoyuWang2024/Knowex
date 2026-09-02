import { AIError } from '../../ai/ai-errors'
import type { AgentExecOptions, AgentRequest, AgentSession } from '../core/agent-types'
import type { LocalAgentBackend } from '../core/agent-backend'

export class LocalAgentRuntime {
  private readonly backends = new Map<string, LocalAgentBackend>()

  register(id: string, backend: LocalAgentBackend): void {
    if (this.backends.has(id)) throw new AIError('INVALID_CONFIG', `Local agent backend already registered: ${id}`)
    this.backends.set(id, backend)
  }

  async execute(backendId: string, request: AgentRequest, options: AgentExecOptions = {}): Promise<AgentSession> {
    const backend = this.backends.get(backendId)
    if (!backend) throw new AIError('UNSUPPORTED_TRANSPORT', `Local agent backend is not registered: ${backendId}`)
    return backend.execute(request, options)
  }
}
