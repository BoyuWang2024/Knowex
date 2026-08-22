/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { createHash } from 'node:crypto'
import type { MemoryExtractionSignalKind } from '../../shared/domain/memory'
import { scanMemorySensitiveContent } from './memory-security'

export type MemorySignalKind = MemoryExtractionSignalKind | 'memory_output' | 'synthesize_output'

export type MemoryEligibilityReason =
  | 'eligible'
  | 'not_persisted'
  | 'trashed'
  | 'unchanged_hash'
  | 'empty_or_short'
  | 'pure_question'
  | 'operation_or_command'
  | 'memory_generated_output'
  | 'synthesize_output'
  | 'sensitive_content'

export interface MemoryEligibilityInput {
  kind: MemorySignalKind
  persisted: boolean
  trashed?: boolean
  text: string
  previousHash?: string
}

export interface MemoryEligibilityDecision {
  eligible: boolean
  reason: MemoryEligibilityReason
  contentHash: string
  sensitiveReasons: string[]
}

export function decideMemoryExtractionEligibility(input: MemoryEligibilityInput): MemoryEligibilityDecision {
  const text = input.text.trim()
  const contentHash = sha256(text)
  if (!input.persisted) return rejected('not_persisted', contentHash)
  if (input.trashed) return rejected('trashed', contentHash)
  if (input.previousHash && input.previousHash === contentHash) return rejected('unchanged_hash', contentHash)
  if (input.kind === 'memory_output') return rejected('memory_generated_output', contentHash)
  if (input.kind === 'synthesize_output') return rejected('synthesize_output', contentHash)
  if (text.length < 12) return rejected('empty_or_short', contentHash)
  if (isPureQuestion(text)) return rejected('pure_question', contentHash)
  if (isOperationOrCommand(text)) return rejected('operation_or_command', contentHash)
  const sensitive = scanMemorySensitiveContent(text)
  if (sensitive.sensitive) {
    return { eligible: false, reason: 'sensitive_content', contentHash, sensitiveReasons: sensitive.findings.map((finding) => finding.reason) }
  }
  return { eligible: true, reason: 'eligible', contentHash, sensitiveReasons: [] }
}

function rejected(reason: MemoryEligibilityReason, contentHash: string): MemoryEligibilityDecision {
  return { eligible: false, reason, contentHash, sensitiveReasons: [] }
}

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function isPureQuestion(text: string): boolean {
  const normalized = text.trim()
  return /[?？]\s*$/.test(normalized) && !/[.!。]\s*.+[?？]/.test(normalized)
}

function isOperationOrCommand(text: string): boolean {
  return /^(please\s+)?(delete|open|run|execute|click|search|summarize|translate|explain)\b/i.test(text)
    || /^(请|帮我)?(删除|打开|运行|执行|点击|搜索|总结|翻译|解释)/.test(text)
    || /^\s*(npm|git|powershell|cmd|python|node)\s+\S+/.test(text)
}
