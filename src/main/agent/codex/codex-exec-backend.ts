/** Default Codex text backend. Publishes a final answer through AgentSession;
 * cancellation also applies to capability probing before the actual request. */
import { cleanupCliWorkdir, createIsolatedCliWorkdir, type SecureProcessRunnerLike } from '../../ai/secure-process-runner'
import { mapCliExit } from '../../ai/connectors/claude-code-cli-connector'
import { buildCodexExecArgs, parseCodexOutput } from '../../ai/codex-exec-protocol'
import { codexImageArgs } from '../../ai/codex-image-input'
import type { AgentExecOptions, AgentRequest, AgentSession } from '../core/agent-types'
import type { LocalAgentBackend } from '../core/agent-backend'
import { createAgentSession } from '../core/agent-session'
import { probeHelp } from '../discovery/executable-resolver'

export class CodexExecBackend implements LocalAgentBackend {
  constructor(private readonly runner: SecureProcessRunnerLike) {}

  async execute(request: AgentRequest, options: AgentExecOptions): Promise<AgentSession> {
    const controller = createAgentSession()
    void this.run(request, options, controller)
    return controller.session
  }

  private async run(request: AgentRequest, options: AgentExecOptions, controller: ReturnType<typeof createAgentSession>): Promise<void> {
    const workdir = createIsolatedCliWorkdir()
    try {
      const help = await probeHelp({ runner: this.runner, executablePath: request.executablePath, args: ['exec', '--help'], cwd: workdir, maxOutputBytes: 200_000, signal: options.signal })
      if (!help.ok) throw mapCliExit(help.text)
      const args = buildCodexExecArgs(help.text, request.model, request.reasoningEffort, request.instructionOnly)
      args.push(...await codexImageArgs(help.text, request.images ?? [], workdir, options.signal))
      const result = await this.runner.run({
        executablePath: request.executablePath,
        args,
        cwd: workdir,
        stdin: request.prompt,
        timeoutMs: request.timeoutMs,
        maxOutputBytes: 1_000_000,
        signal: options.signal
      })
      if (result.exitCode !== 0) throw mapCliExit(result.stderr || result.stdout)
      const output = parseCodexOutput(result.stdout)
      controller.emit({ type: 'text', content: output })
      controller.complete({ status: 'completed', output })
    } catch (error) {
      controller.complete(errorResult(error))
    } finally {
      await cleanupCliWorkdir(workdir)
    }
  }
}

function errorResult(error: unknown): { status: 'failed' | 'cancelled' | 'timeout'; output: string; error: string } {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  if (code === 'REQUEST_CANCELLED') return { status: 'cancelled', output: '', error: 'The AI request was cancelled.' }
  if (code === 'LOCAL_TOOL_TIMEOUT') return { status: 'timeout', output: '', error: 'The local AI tool timed out.' }
  return { status: 'failed', output: '', error: error instanceof Error ? error.message : String(error) }
}
