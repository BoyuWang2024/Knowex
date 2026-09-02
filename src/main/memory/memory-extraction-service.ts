/** Runs bounded Memory candidate extraction through an explicit AI connection; it never calls ordinary AIService.ask or injects Memory into extraction prompts. */
import type { AIRequest, AIResponse } from '../ai/ai-types'
import type { StoredAIConnection } from '../storage/config-store'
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
    const connection = await this.connections.getConnection(input.connectionId)
    const sourceText = input.sourceText.slice(0, 8192)
    const request: AIRequest = {
      systemPrompt: SYSTEM_PROMPT,
      evidenceText: sourceText,
      messages: [{ role: 'user', content: buildExtractionPrompt(sourceText) }],
      images: []
    }
    const response = await this.provider.ask(request, { connection, signal: input.signal })
    return { promptVersion: PROMPT_VERSION, candidates: parseMemoryExtractionCandidates(response.text.slice(0, 4000), sourceText) }
  }
}

function buildExtractionPrompt(sourceText: string): string {
  return [
    'Persisted source text:',
    sourceText,
    '',
    'Return {"candidates":[{"claim":"...","kind":"fact","evidenceQuote":"exact persisted quote","confidence":0.0,"entitySlugs":[]}]}',
    'Do not include ids, source ids, document ids, region ids, timestamps, visibility, slot keys, markdown fences, or commentary.'
  ].join('\n')
}
