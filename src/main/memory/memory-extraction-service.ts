/** Runs bounded Memory candidate extraction through an explicit AI connection; it never calls ordinary AIService.ask or injects Memory into extraction prompts. */
import type { AIRequest, AIResponse } from '../ai/ai-types'
import { MEMORY_LIMITS } from '../../shared/domain/memory'
import { normalizeAIRequestTimeoutMs, waitForRequest } from '../ai/request-lifecycle'
import { AIError } from '../ai/ai-errors'
import type { StoredAIConnection } from '../storage/config-store'
import type { AIInferenceOptions } from '../../shared/domain/ai-inference'
import { applyInferenceOptions } from '../ai/inference-options'
import { parseMemoryExtractionCandidates, type MemoryExtractionCandidate } from './memory-candidate-schema'

export interface MemoryExtractionAIConnections {
  getConnection(connectionId?: string): Promise<StoredAIConnection>
}

export interface MemoryExtractionProvider {
  ask(request: AIRequest, context: { connection: StoredAIConnection; signal?: AbortSignal }): Promise<AIResponse>
}

export interface MemoryExtractionServiceInput {
  sourceText: string
  connectionId?: string
  inference?: Omit<AIInferenceOptions, 'connectionId'>
  signal?: AbortSignal
}

const SYSTEM_PROMPT = 'Extract durable Knowex Memory candidates from persisted source text only. Return strict JSON only.'
const PROMPT_VERSION = 'memory-extract-v1'

export class MemoryExtractionService {
  constructor(
    private readonly connections: MemoryExtractionAIConnections,
    private readonly provider: MemoryExtractionProvider
  ) {}

  async extract(input: MemoryExtractionServiceInput): Promise<{ promptVersion: string; candidates: MemoryExtractionCandidate[] }> {
    input.signal?.throwIfAborted()
    const controller = new AbortController()
    const cancel = (): void => controller.abort(input.signal?.reason)
    input.signal?.addEventListener('abort', cancel, { once: true })
    const started = Date.now()
    const timeout = (): void => controller.abort(new AIError('TIMEOUT', 'Memory extraction timed out.'))
    let timer = setTimeout(timeout, normalizeAIRequestTimeoutMs(undefined))
    const operation = async (): Promise<{ promptVersion: string; candidates: MemoryExtractionCandidate[] }> => {
      const connection = applyInferenceOptions(await this.connections.getConnection(input.connectionId), input.inference)
      controller.signal.throwIfAborted()
      clearTimeout(timer)
      const remaining = normalizeAIRequestTimeoutMs(connection.timeoutMs) - (Date.now() - started)
      if (remaining <= 0) timeout()
      controller.signal.throwIfAborted()
      timer = setTimeout(timeout, remaining)
      const sourceText = input.sourceText.slice(0, 8192)
      const request: AIRequest = {
        systemPrompt: SYSTEM_PROMPT,
        evidenceText: sourceText,
        messages: [{ role: 'user', content: buildExtractionPrompt(sourceText) }],
        images: []
      }
      const response = await this.provider.ask(request, { connection, signal: controller.signal })
      controller.signal.throwIfAborted()
      return { promptVersion: PROMPT_VERSION, candidates: parseMemoryExtractionCandidates(response.text, sourceText) }
    }
    try { return await waitForRequest(operation(), controller.signal) }
    finally {
      clearTimeout(timer)
      input.signal?.removeEventListener('abort', cancel)
    }
  }
}

function buildExtractionPrompt(sourceText: string): string {
  return [
    'Persisted source text:',
    sourceText,
    '',
    'Return {"candidates":[{"claim":"...","kind":"fact","evidenceQuote":"exact persisted quote","confidence":0.0,"entitySlugs":[]}]}',
    `Return at most ${MEMORY_LIMITS.automaticCandidateMaxCount} distinct candidates. If there is nothing durable to remember, return {"candidates":[]}. Keep the entire JSON response within 4000 characters.`,
    'Do not include ids, source ids, document ids, region ids, timestamps, visibility, slot keys, markdown fences, or commentary.'
  ].join('\n')
}
