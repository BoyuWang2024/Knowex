/** Non-streaming Claude fallback; shares CLI argument validation and carries
 * the same model/effort snapshot as the streaming backend. */
import { buildClaudeArgs, mapCliExit, parseClaudeOutput } from '../../ai/connectors/claude-code-cli-connector'
import { cleanupCliWorkdir, createIsolatedCliWorkdir } from '../../ai/secure-process-runner'
import type { SecureProcessRunnerLike } from '../../ai/secure-process-runner'
import type { AgentExecOptions, AgentRequest, AgentSession } from '../core/agent-types'
import type { LocalAgentBackend } from '../core/agent-backend'
import { createAgentSession } from '../core/agent-session'
import { probeHelp } from '../discovery/executable-resolver'

export class ClaudeJsonBackend implements LocalAgentBackend {
  constructor(private readonly runner: SecureProcessRunnerLike) {}

  async execute(request: AgentRequest, options: AgentExecOptions): Promise<AgentSession> {
    const controller = createAgentSession()
    void this.run(request, options, controller)
    return controller.session
  }

  private async run(request: AgentRequest, options: AgentExecOptions, controller: ReturnType<typeof createAgentSession>): Promise<void> {
    const workdir = createIsolatedCliWorkdir()
    try {
      const help = await probeHelp({ runner: this.runner, executablePath: request.executablePath, args: ['--help'], cwd: workdir })
      if (!help.ok) throw mapCliExit(help.text)
      const result = await this.runner.run({
        executablePath: request.executablePath,
        args: buildClaudeArgs(help.text, request.model, request.reasoningEffort, request.instructionOnly),
        cwd: workdir,
        stdin: request.prompt,
        timeoutMs: request.timeoutMs,
        maxOutputBytes: 1_000_000,
        signal: options.signal
      })
      if (result.exitCode !== 0) throw mapCliExit(result.stderr || result.stdout)
      const output = parseClaudeOutput(result.stdout)
      controller.emit({ type: 'text', content: output })
      controller.complete({ status: 'completed', output })
    } catch (error) {
      controller.complete({ status: errorCode(error), output: '', error: error instanceof Error ? error.message : String(error) })
    } finally {
      await cleanupCliWorkdir(workdir)
    }
  }
}

function errorCode(error: unknown): 'failed' | 'cancelled' | 'timeout' {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  if (code === 'REQUEST_CANCELLED') return 'cancelled'
  if (code === 'LOCAL_TOOL_TIMEOUT') return 'timeout'
  return 'failed'
}
