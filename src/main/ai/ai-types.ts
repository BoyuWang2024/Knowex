/** Shared main-process AI runtime types; request fields must remain provider-neutral so Memory, vision, and CLI transports share one safety path. */
import type { AskAIResult } from '../../shared/contracts/schemas/ai'
import type { AITransport } from '../../shared/domain/models'
import type { StoredAIConnection } from '../storage/config-store'

export interface AIImageInput {
  mimeType: 'image/png'
  dataUrl: string
}

export interface AIMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AIRequest {
  instructionOnly?: boolean
  systemPrompt: string
  evidenceText: string
  memoryText?: string
  messages: AIMessage[]
  images: AIImageInput[]
}

export interface AIResponse {
  text: string
  providerRequestId?: string
  usage?: {
    inputTokens?: number
    outputTokens?: number
  }
}

export interface AIConnectionTestResult {
  ok: boolean
  message: string
}

export interface AIConnectorContext {
  connection: StoredAIConnection
  apiKey?: string
  signal?: AbortSignal
}

export interface AIConnectorRegistration {
  transport: AITransport
}

export type { AskAIResult }
