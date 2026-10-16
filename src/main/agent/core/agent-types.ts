/** Local runtime contracts: model/effort are immutable request choices; process
 * adapters own execution and cancellation and never rewrite user CLI settings. */
import type { Readable, Writable } from 'node:stream'
import type { AIReasoningEffort } from '../../../shared/domain/ai-inference'
import type { AIImageInput } from '../../ai/ai-types'

export type LocalAgentProvider = 'codex' | 'claude-code' | string

export interface AgentRequest {
  instructionOnly?: boolean
  provider: LocalAgentProvider
  prompt: string
  images?: AIImageInput[]
  model?: string
  reasoningEffort?: AIReasoningEffort
  executablePath: string
  timeoutMs?: number
}

export interface AgentExecOptions {
  signal?: AbortSignal
}

export type AgentEvent =
  | { type: 'text'; content: string }
  | { type: 'thinking'; content: string }
  | { type: 'tool-use'; tool: string; callId?: string; input?: unknown }
  | { type: 'tool-result'; tool: string; callId?: string; output: string }
  | { type: 'status'; status: string }
  | { type: 'error'; error: string }
  | { type: 'usage'; usage: AgentUsage }

export interface AgentUsage {
  inputTokens?: number
  outputTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
}

export interface AgentResult {
  status: 'completed' | 'failed' | 'cancelled' | 'timeout'
  output: string
  error?: string
  sessionId?: string
  usage?: AgentUsage
}

export interface AgentSession {
  events: AsyncIterable<AgentEvent>
  result: Promise<AgentResult>
}

export interface LocalProcessOptions {
  cwd: string
  env?: NodeJS.ProcessEnv
  stdin?: string
  timeoutMs?: number
  maxStdoutBytes?: number
  maxStderrBytes?: number
  signal?: AbortSignal
  diagnosticProvider?: string
}

export interface LocalProcessExit {
  exitCode: number | null
  signal: NodeJS.Signals | null
  durationMs: number
  timedOut: boolean
  cancelled: boolean
  stdoutTail: string
  stderrTail: string
}

export interface OwnedProcess {
  readonly pid?: number
  readonly stdin: Writable
  readonly stdout: Readable
  readonly stderr: Readable
  wait(): Promise<LocalProcessExit>
  terminate(reason?: string): Promise<void>
  kill(reason?: string): Promise<void>
  diagnostics(): ProcessDiagnostics
}

export interface ProcessDiagnostics {
  provider?: string
  executablePath: string
  argCount: number
  flags: string[]
  promptByteCount: number
  exitCode?: number | null
  signal?: NodeJS.Signals | null
  durationMs?: number
}

export interface LocalProcessRuntime {
  spawn(executable: string, args: readonly string[], options: LocalProcessOptions): Promise<OwnedProcess>
}
