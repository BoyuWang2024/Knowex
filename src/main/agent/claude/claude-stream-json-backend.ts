/** Claude streaming adapter with bounded protocol output and owned cleanup;
 * fallback and streaming must preserve identical model/effort choices. */
import { once } from 'node:events'
import type { Readable } from 'node:stream'
import { cleanupCliWorkdir, createIsolatedCliWorkdir, stripAnsi, type SecureProcessRunnerLike } from '../../ai/secure-process-runner'
import { buildClaudeArgs, mapCliExit } from '../../ai/connectors/claude-code-cli-connector'
import { AIError } from '../../ai/ai-errors'
import type { AgentExecOptions, AgentRequest, AgentResult, AgentSession, LocalProcessRuntime } from '../core/agent-types'
import type { LocalAgentBackend } from '../core/agent-backend'
import { createAgentSession } from '../core/agent-session'
import { probeHelp } from '../discovery/executable-resolver'
import { mapClaudeStreamEvent } from './claude-event-mapper'
import { ClaudeJsonBackend } from './claude-json-backend'

const MAX_JSONL_LINE_BYTES = 1_000_000

export class ClaudeStreamJsonBackend implements LocalAgentBackend {
  constructor(
    private readonly processRuntime: LocalProcessRuntime,
    private readonly runner: SecureProcessRunnerLike,
    private readonly legacyFallback = new ClaudeJsonBackend(runner)
  ) {}

  async execute(request: AgentRequest, options: AgentExecOptions): Promise<AgentSession> {
    const helpWorkdir = createIsolatedCliWorkdir()
    try {
      const help = await probeHelp({ runner: this.runner, executablePath: request.executablePath, args: ['--help'], cwd: helpWorkdir })
      if (!help.ok) throw mapCliExit(help.text)
      if (!/\bstream-json\b/i.test(help.text)) return this.legacyFallback.execute(request, options)
      const controller = createAgentSession()
      void this.runStream(request, options, help.text, controller)
      return controller.session
    } finally {
      await cleanupCliWorkdir(helpWorkdir)
    }
  }

  private async runStream(request: AgentRequest, options: AgentExecOptions, help: string, controller: ReturnType<typeof createAgentSession>): Promise<void> {
    const workdir = createIsolatedCliWorkdir()
    try {
      const args = buildClaudeArgs(help, request.model, request.reasoningEffort, request.instructionOnly)
      const formatIndex = args.findIndex((arg, index) => arg === '--output-format' && args[index + 1] === 'json')
      if (formatIndex >= 0) args[formatIndex + 1] = 'stream-json'
      const child = await this.processRuntime.spawn(request.executablePath, args, {
        cwd: workdir,
        stdin: request.prompt,
        timeoutMs: request.timeoutMs,
        maxStdoutBytes: 1_000_000,
        maxStderrBytes: 200_000,
        signal: options.signal,
        diagnosticProvider: 'claude-code'
      })
      const state: { outputChunks: string[]; final?: AgentResult; failed?: string } = { outputChunks: [] }
      const stdoutDone = parseJsonLines(child.stdout, (line) => this.handleLine(line, controller, state))
      const exit = await child.wait()
      await stdoutDone
      if (exit.cancelled) controller.complete({ status: 'cancelled', output: '', error: 'The AI request was cancelled.' })
      else if (exit.timedOut) controller.complete({ status: 'timeout', output: '', error: 'The local AI tool timed out.' })
      else if (state.failed) controller.complete({ status: 'failed', output: '', error: state.failed })
      else if (exit.exitCode !== 0) controller.complete({ status: 'failed', output: '', error: stripAnsi(exit.stderrTail || exit.stdoutTail) })
      else controller.complete(state.final ?? { status: 'completed', output: state.outputChunks.join('').trim() })
    } catch (error) {
      controller.complete(toFailedResult(error))
    } finally {
      await cleanupCliWorkdir(workdir)
    }
  }

  private handleLine(line: string, controller: ReturnType<typeof createAgentSession>, state: { outputChunks: string[]; final?: AgentResult; failed?: string }): void {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      state.failed = 'Claude Code returned malformed stream-json output.'
      controller.emit({ type: 'error', error: state.failed })
      return
    }
    const mapped = mapClaudeStreamEvent(parsed)
    for (const event of mapped.events) {
      controller.emit(event)
      if (event.type === 'text' && !mapped.result) state.outputChunks.push(event.content)
    }
    if (mapped.permissionRequest) state.failed = 'Claude Code requested an interactive permission that Knowex cannot approve in Phase 1.'
    if (mapped.result) {
      const output = (mapped.result.output ?? state.outputChunks.join('')).trim()
      state.final = { status: 'completed', output, sessionId: mapped.result.sessionId, usage: mapped.result.usage }
    }
  }
}

export async function parseJsonLines(stream: Readable, onLine: (line: string) => void): Promise<void> {
  let buffer = ''
  let failure: Error | undefined
  stream.setEncoding('utf8')
  stream.on('data', (chunk: string) => {
    if (failure) return
    buffer += chunk
    if (Buffer.byteLength(buffer, 'utf8') > MAX_JSONL_LINE_BYTES) {
      failure = new AIError('LOCAL_TOOL_OUTPUT_TOO_LARGE', 'The local AI tool produced an oversized JSONL line.')
      stream.destroy(failure)
      return
    }
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''
    for (const line of lines) if (line.trim()) onLine(line)
  })
  await Promise.race([once(stream, 'end'), once(stream, 'error')]).catch((error: unknown) => {
    failure = error instanceof Error ? error : new Error(String(error))
  })
  if (failure) throw failure
  if (buffer.trim()) onLine(buffer)
}

function toFailedResult(error: unknown): AgentResult {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  if (code === 'REQUEST_CANCELLED') return { status: 'cancelled', output: '', error: 'The AI request was cancelled.' }
  if (code === 'LOCAL_TOOL_TIMEOUT') return { status: 'timeout', output: '', error: 'The local AI tool timed out.' }
  return { status: 'failed', output: '', error: error instanceof Error ? error.message : String(error) }
}
