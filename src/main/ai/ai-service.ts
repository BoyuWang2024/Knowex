/** AI question service; composes active connections, optional untrusted Memory context, request budgets, cancellation, and provider connectors. */
import type { TranslateSelectionInput } from '../../shared/contracts/schemas/translation'
import { buildTranslationRequest } from './translation-request'
import type { AskAIInput, AskVideoInput } from '../../shared/contracts/ipc'
import type { AskAIResult, RecognizeImageInput, RecognizeImageResult } from '../../shared/contracts/schemas/ai'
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
import { buildImageOcrRequest } from './image-ocr'
import { normalizeAIRequestTimeoutMs, waitForRequest } from './request-lifecycle'
import type { AIInferenceOptions } from '../../shared/domain/ai-inference'
import { applyInferenceOptions } from './inference-options'
export { normalizeAIRequestTimeoutMs } from './request-lifecycle'

export interface PreparedAIAsk {
  connection: StoredAIConnection
  request: AIRequest
  memoryTrace?: MemoryUseTrace
}

export interface PreparedVideoEvidence {
  input: AskVideoInput
  video: VideoRecord
  imageAssetPath?: string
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

  /** Translation shares provider limits/cancellation but never reads or writes notes/Memory. */
  async translate(input: TranslateSelectionInput): Promise<AskAIResult> {
    return this.execute(input.requestId, async () => buildTranslationRequest(input), '', false, input.inference)
  }

  async ask(input: AskAIInput): Promise<AskAIResult> {
    return this.execute(input.requestId, () => this.promptBuilder.build(input), input.question, input.useMemory !== false, input.inference)
  }

  /** Explicit Skills tasks share connection selection, request budget and cancel
   * handling. Memory is excluded unless a user supplies it as task material. */
  async askTask(requestId: string, request: AIRequest, inference?: AIInferenceOptions): Promise<AskAIResult> {
    return this.execute(requestId, async () => request, '', false, inference)
  }

  async recognizeImage(input: RecognizeImageInput): Promise<RecognizeImageResult> {
    if (input.inference?.connectionId && input.inference.connectionId !== input.connectionId) throw new AIError('INVALID_CONFIG', 'OCR connection and model selection must refer to the same connection.')
    const result = await this.execute(input.requestId, async () => buildImageOcrRequest(input.imageDataUrl), '', false, { ...input.inference, connectionId: input.connectionId })
    const text = result.answer.trim()
    if (!text || text.length > 40_000) throw new AIError('INVALID_RESPONSE', 'OCR 返回为空或过长，请缩小识别区域后重试。 / OCR returned empty or excessive text; try a smaller image region.')
    return { text }
  }

  async prepareAsk(input: Omit<AskAIInput, 'requestId'>): Promise<PreparedAIAsk> {
    return this.prepareRequest(() => this.promptBuilder.build(input), input.question, input.useMemory !== false, input.inference)
  }

  async prepareVideoAsk(input: AskVideoInput, video: VideoRecord, imageAssetPath?: string): Promise<PreparedAIAsk> {
    return this.prepareRequest(() => this.promptBuilder.buildVideo(input, video, imageAssetPath), input.question, true, input.inference)
  }

  async askVideo(input: AskVideoInput, video: VideoRecord, imageAssetPath?: string): Promise<AskAIResult> {
    return this.askVideoWithPreparation(input, async () => ({ input, video, imageAssetPath }))
  }

  /** Domain evidence preparation shares the same cancellation handle and total
   * connection deadline as prompt assembly and the provider request. */
  async askVideoWithPreparation(input: AskVideoInput, prepare: (signal: AbortSignal) => Promise<PreparedVideoEvidence>): Promise<AskAIResult> {
    return this.execute(input.requestId, async signal => {
      const evidence = await prepare(signal)
      signal.throwIfAborted()
      return this.promptBuilder.buildVideo(evidence.input, evidence.video, evidence.imageAssetPath)
    }, input.question, true, input.inference)
  }

  cancel(requestId: string): { cancelled: boolean } {
    const controller = this.activeRequests.get(requestId)
    if (!controller) return { cancelled: false }
    controller.abort(new AIError('REQUEST_CANCELLED', 'The AI request was cancelled.'))
    return { cancelled: true }
  }

  private async execute(requestId: string | undefined, buildRequest: (signal: AbortSignal) => Promise<AIRequest>, query: string, useMemory: boolean, inference?: AIInferenceOptions): Promise<AskAIResult> {
    if (requestId && this.activeRequests.has(requestId)) {
      throw new AIError('INVALID_CONFIG', 'An AI request with this id is already in progress.')
    }
    const controller = new AbortController()
    const started = Date.now()
    const onTimeout = (): void => controller.abort(new AIError('TIMEOUT', 'The AI request timed out.'))
    // Cover preparation too. Racing the signal releases the UI even if a
    // dependency ignores it; checkpoints prevent a late preparation from sending.
    let timeout = setTimeout(onTimeout, normalizeAIRequestTimeoutMs(undefined))
    if (requestId) this.activeRequests.set(requestId, controller)
    const operation = async (): Promise<AskAIResult> => {
      const connection = await this.resolveConnection(inference)
      controller.signal.throwIfAborted()
      clearTimeout(timeout)
      const remaining = normalizeAIRequestTimeoutMs(connection.timeoutMs) - (Date.now() - started)
      if (remaining <= 0) onTimeout()
      controller.signal.throwIfAborted()
      timeout = setTimeout(onTimeout, remaining)
      const { request, memoryTrace } = await this.prepareRequestForConnection(connection, () => buildRequest(controller.signal), query, useMemory)
      controller.signal.throwIfAborted()
      const connector = this.registry.get(connection.transport)
      const apiKey = isLocalTransport(connection.transport) ? undefined : await this.readApiKey(connection.id)
      controller.signal.throwIfAborted()
      const response = await connector.ask(request, { connection: { ...connection, timeoutMs: normalizeAIRequestTimeoutMs(connection.timeoutMs) }, apiKey, signal: controller.signal })
      controller.signal.throwIfAborted()
      return { answer: response.text, memoryTrace }
    }
    try {
      return await waitForRequest(operation(), controller.signal)
    } finally {
      clearTimeout(timeout)
      if (requestId && this.activeRequests.get(requestId) === controller) this.activeRequests.delete(requestId)
    }
  }

  private async readApiKey(connectionId: string): Promise<string> {
    try {
      return await this.credentials.getAIKey(connectionId)
    } catch (error) {
      throw new AIError('MISSING_API_KEY', 'Configure an API key for the active AI connection before asking a question.', { cause: error })
    }
  }

  private async prepareRequest(buildRequest: () => Promise<AIRequest>, query: string, useMemory: boolean, inference?: AIInferenceOptions): Promise<PreparedAIAsk> {
    const connection = await this.resolveConnection(inference)
    return {
      connection,
      ...await this.prepareRequestForConnection(connection, buildRequest, query, useMemory)
    }
  }

  private async resolveConnection(inference?: AIInferenceOptions): Promise<StoredAIConnection> {
    const connection = inference?.connectionId ? await this.connections.getConnection(inference.connectionId) : await this.connections.getActiveConnection()
    return applyInferenceOptions(connection, inference)
  }

  private async prepareRequestForConnection(connection: StoredAIConnection, buildRequest: () => Promise<AIRequest>, query: string, useMemory: boolean): Promise<Omit<PreparedAIAsk, 'connection'>> {
    if (!connection.model?.trim() && !isLocalTransport(connection.transport)) {
      throw new AIError('MISSING_MODEL', 'Choose a model before asking a question.')
    }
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

function isLocalTransport(transport: string): boolean {
  return transport === 'codex-cli' || transport === 'claude-code-cli'
}
