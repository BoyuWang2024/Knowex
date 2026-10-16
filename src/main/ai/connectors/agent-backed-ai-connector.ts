/** Adapts owned agent sessions to the public AI contract. Terminal failures
 * supersede partial output and diagnostics use shared safe error categories. */
import type { AITransport } from '../../../shared/domain/models'
import { LocalAgentRuntime } from '../../agent/runtime/local-agent-runtime'
import type { AgentEvent, AgentResult } from '../../agent/core/agent-types'
import { AIError, localToolFileAccessError } from '../ai-errors'
import type { AIConnectorContext, AIRequest, AIResponse } from '../ai-types'
import { serializeCliPrompt } from '../cli-prompt-serializer'
import type { AIConnector } from './ai-connector'

export class AgentBackedAIConnector implements AIConnector {
  constructor(
    readonly transport: AITransport,
    private readonly backendId: string,
    private readonly runtime: LocalAgentRuntime
  ) {}

  async ask(request: AIRequest, context: AIConnectorContext): Promise<AIResponse> {
    if (request.images.length && this.transport !== 'codex-cli') throw new AIError('UNSUPPORTED_CAPABILITY', '此本机连接尚不支持图片，请选择 Codex 或支持图片的连接。 / Image input requires Codex or another image-capable connection.')
    if (!context.connection.executablePath) throw new AIError('LOCAL_TOOL_INVALID_PATH', 'Choose a local agent executable before asking a question.')

    const session = await this.runtime.execute(this.backendId, {
      instructionOnly: request.instructionOnly,
      images: request.images,
      provider: context.connection.provider,
      executablePath: context.connection.executablePath,
      model: context.connection.model,
      reasoningEffort: context.connection.reasoningEffort,
      timeoutMs: context.connection.timeoutMs,
      prompt: serializeCliPrompt(request)
    }, { signal: context.signal })

    const chunks: string[] = []
    const drain = drainAgentEvents(session.events, (event) => {
      if (event.type === 'text') chunks.push(event.content)
    })
    const [result] = await Promise.all([session.result, drain])
    return this.toAIResponse(result, chunks.join(''))
  }

  private toAIResponse(result: AgentResult, streamedText: string): AIResponse {
    if (result.status === 'cancelled') throw new AIError('REQUEST_CANCELLED', 'The AI request was cancelled.')
    if (result.status === 'timeout') throw new AIError('LOCAL_TOOL_TIMEOUT', 'The local AI tool timed out.')
    if (result.status === 'failed') throw classifyLocalAgentError(result.error)
    const text = (result.output || streamedText).trim()
    if (!text) throw new AIError('LOCAL_TOOL_EMPTY_OUTPUT', 'The local AI tool returned no answer text.')
    return {
      text,
      usage: result.usage ? {
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens
      } : undefined
    }
  }
}

async function drainAgentEvents(events: AsyncIterable<AgentEvent>, onEvent: (event: AgentEvent) => void): Promise<void> {
  for await (const event of events) onEvent(event)
}

function classifyLocalAgentError(error = 'The local AI tool exited with an error.'): AIError {
  const fileAccess = localToolFileAccessError(error)
  if (fileAccess) return fileAccess
  const lower = error.toLowerCase()
  if (lower.includes('does not support image input')) return new AIError('LOCAL_TOOL_VERSION_UNSUPPORTED', '此 Codex CLI 不支持图片输入，请更新 CLI。 / This Codex CLI does not support image input; update it.')
  if (lower.includes('path does not exist') || lower.includes('invalid path') || lower.includes('must be a file')) {
    return new AIError('LOCAL_TOOL_INVALID_PATH', 'The local AI tool path is invalid.')
  }
  if (lower.includes('could not be started') || lower.includes('spawn') || lower.includes('enoent')) {
    return new AIError('LOCAL_TOOL_LAUNCH_FAILED', 'The local AI tool could not be started.')
  }
  if (lower.includes('auth') || lower.includes('login') || lower.includes('not logged in')) {
    return new AIError('LOCAL_TOOL_NOT_AUTHENTICATED', 'The local AI tool is not authenticated. Sign in with the CLI and try again.')
  }
  if (lower.includes('timeout')) return new AIError('LOCAL_TOOL_TIMEOUT', 'The local AI tool timed out.')
  if (lower.includes('too much output') || lower.includes('oversized')) return new AIError('LOCAL_TOOL_OUTPUT_TOO_LARGE', 'The local AI tool produced too much output.')
  if (lower.includes('malformed') || lower.includes('invalid json') || lower.includes('json-rpc') || lower.includes('protocol')) {
    return new AIError('LOCAL_TOOL_INVALID_JSON', 'The local AI tool returned malformed protocol output.')
  }
  if (lower.includes('permission') || lower.includes('approval') || lower.includes('denied')) {
    return new AIError('PERMISSION_DENIED', 'The local AI tool requested a permission Knowex cannot grant in this mode.')
  }
  if (lower.includes('network') || lower.includes('econn') || lower.includes('certificate')) {
    return new AIError('LOCAL_TOOL_NETWORK_ERROR', 'The local AI tool could not reach its service. Check network, proxy, certificates, and provider status.')
  }
  if (lower.includes('unsupported')) return new AIError('LOCAL_TOOL_VERSION_UNSUPPORTED', 'The local AI tool version does not support the required capability.')
  return new AIError('LOCAL_TOOL_EXIT_ERROR', 'The local AI tool exited with an error.')
}
