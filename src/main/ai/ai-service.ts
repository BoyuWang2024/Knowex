/** AI question service; composes active connections, optional untrusted Memory context, request budgets, cancellation, and provider connectors. */
import type { AskAIInput, AskVideoInput } from '../../shared/contracts/ipc'
import type { AskAIResult } from '../../shared/contracts/schemas/ai'
import type { VideoRecord } from '../../shared/domain/models'
import type { MemoryUseTrace } from '../../shared/domain/memory'
import { CredentialStore } from '../storage/credential-store'
import type { MemoryContextAssembler } from '../memory/memory-context-assembler'
import type { StoredAIConnection } from '../storage/config-store'
import { AIConnectionService } from './ai-connection-service'
import { AIError } from './ai-errors'
import type { AIRequest } from './ai-types'
import { PromptBuilder } from './prompt-builder'
import { ProviderRegistry } from './provider-registry'
import { assertAIRequestBudget } from './request-budget'

export interface PreparedAIAsk {
  connection: StoredAIConnection
  request: AIRequest
  memoryTrace?: MemoryUseTrace
}

export class AIService {
  private readonly activeRequests = new Map<string, AbortController>()

  constructor(
    private readonly connections: AIConnectionService,
    private readonly credentials: CredentialStore,
    private readonly promptBuilder: PromptBuilder,
    private readonly registry: ProviderRegistry,
    private readonly memoryContext?: MemoryContextAssembler
  ) {}

  async ask(input: AskAIInput): Promise<AskAIResult> {
    return this.execute(input.requestId, () => this.promptBuilder.build(input), input.question, input.useMemory !== false)
  }

  async prepareAsk(input: Omit<AskAIInput, 'requestId'>): Promise<PreparedAIAsk> {
    return this.prepareRequest(() => this.promptBuilder.build(input), input.question, input.useMemory !== false)
  }

  async prepareVideoAsk(input: AskVideoInput, video: VideoRecord, imageAssetPath?: string): Promise<PreparedAIAsk> {
    return this.prepareRequest(() => this.promptBuilder.buildVideo(input, video, imageAssetPath), input.question, true)
  }

  async askVideo(input: AskVideoInput, video: VideoRecord, imageAssetPath?: string): Promise<AskAIResult> {
    return this.execute(input.requestId, () => this.promptBuilder.buildVideo(input, video, imageAssetPath), input.question, true)
  }

  cancel(requestId: string): { cancelled: boolean } {
    const controller = this.activeRequests.get(requestId)
    if (!controller) return { cancelled: false }
    controller.abort(new AIError('REQUEST_CANCELLED', 'The AI request was cancelled.'))
    this.activeRequests.delete(requestId)
    return { cancelled: true }
  }

  private async execute(requestId: string | undefined, buildRequest: () => Promise<AIRequest>, query: string, useMemory: boolean): Promise<AskAIResult> {
    const controller = new AbortController()
    let timedOut = false
    if (requestId) this.activeRequests.set(requestId, controller)
    try {
      const connection = await this.connections.getActiveConnection()
      const timeout = setTimeout(() => {
        timedOut = true
        controller.abort(new AIError('TIMEOUT', 'The AI request timed out.'))
      }, normalizeAIRequestTimeoutMs(connection.timeoutMs))
      try {
        if (!connection.model?.trim() && !isLocalTransport(connection.transport)) {
          throw new AIError('MISSING_MODEL', 'Choose a model before asking a question.')
        }
        const { request, memoryTrace } = await this.prepareRequestForConnection(connection, buildRequest, query, useMemory)
        const connector = this.registry.get(connection.transport)
        const apiKey = isLocalTransport(connection.transport) ? undefined : await this.readApiKey(connection.id)
        const response = await connector.ask(request, { connection: { ...connection, timeoutMs: normalizeAIRequestTimeoutMs(connection.timeoutMs) }, apiKey, signal: controller.signal })
        return { answer: response.text, memoryTrace }
      } finally {
        clearTimeout(timeout)
      }
    } catch (error) {
      if (timedOut && error instanceof AIError && error.code === 'REQUEST_CANCELLED') {
        throw new AIError('TIMEOUT', 'The AI request timed out.', { cause: error })
      }
      if (controller.signal.aborted && requestId && !timedOut && error instanceof AIError && error.code !== 'TIMEOUT') {
        throw new AIError('REQUEST_CANCELLED', 'The AI request was cancelled.', { cause: error })
      }
      throw error
    } finally {
      if (requestId) this.activeRequests.delete(requestId)
    }
  }

  private async readApiKey(connectionId: string): Promise<string> {
    try {
      return await this.credentials.getAIKey(connectionId)
    } catch (error) {
      throw new AIError('MISSING_API_KEY', 'Configure an API key for the active AI connection before asking a question.', { cause: error })
    }
  }

  private async prepareRequest(buildRequest: () => Promise<AIRequest>, query: string, useMemory: boolean): Promise<PreparedAIAsk> {
    const connection = await this.connections.getActiveConnection()
    return {
      connection,
      ...await this.prepareRequestForConnection(connection, buildRequest, query, useMemory)
    }
  }

  private async prepareRequestForConnection(connection: StoredAIConnection, buildRequest: () => Promise<AIRequest>, query: string, useMemory: boolean): Promise<Omit<PreparedAIAsk, 'connection'>> {
    const { request, memoryTrace } = await this.applyMemoryContext(await buildRequest(), query, useMemory)
    assertAIRequestBudget(request)
    if (request.images.length > 0 && !connection.capabilities.vision) {
      throw new AIError('UNSUPPORTED_CAPABILITY', 'The active AI connection does not support image annotations. Switch to a connection that supports images.')
    }
    return { request, memoryTrace }
  }

  private async applyMemoryContext(request: AIRequest, query: string, useMemory: boolean): Promise<{ request: AIRequest; memoryTrace?: MemoryUseTrace }> {
    if (!useMemory || !this.memoryContext) return { request }
    const result = await this.memoryContext.assemble({ query })
    return {
      request: result.memoryText ? { ...request, memoryText: result.memoryText } : request,
      memoryTrace: result.trace
    }
  }
}

export function normalizeAIRequestTimeoutMs(value: number | undefined, minimum = 10_000, maximum = 180_000): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 90_000
  return Math.min(maximum, Math.max(minimum, Math.floor(value)))
}

function isLocalTransport(transport: string): boolean {
  return transport === 'codex-cli' || transport === 'claude-code-cli'
}
