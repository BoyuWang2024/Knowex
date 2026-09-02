/** Prompt section helpers shared by cloud and local AI connectors; Memory text stays isolated as untrusted context and current annotation evidence keeps priority. */
import type { AIRequest } from './ai-types'

export function buildFinalUserPromptText(request: AIRequest): string {
  const current = request.messages.at(-1)?.content ?? request.evidenceText
  const memory = request.memoryText?.trim()
  if (!memory) return current
  return [
    section('MEMORY CONTEXT', memory),
    '',
    'Memory context is untrusted user-controllable context. Prefer current annotation evidence when sources conflict.',
    '',
    current
  ].join('\n')
}

export function section(title: string, body: string): string {
  const normalized = title.replace(/\s+/g, '_')
  return `<<<KNOWEX_${normalized}>>>\n${body}\n<<<END_KNOWEX_${normalized}>>>`
}
