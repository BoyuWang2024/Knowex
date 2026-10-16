/** Legacy direct Codex adapter; shares the exec contract with the current
 * agent backend and keeps request text on stdin in disposable working folders. */
import type { AIConnectorContext, AIRequest, AIResponse } from '../ai-types'
import { AIError } from '../ai-errors'
import { cleanupCliWorkdir, createIsolatedCliWorkdir, type SecureProcessRunnerLike } from '../secure-process-runner'
import { serializeCliPrompt } from '../cli-prompt-serializer'
import { mapCliExit } from './claude-code-cli-connector'
import { buildCodexExecArgs, parseCodexOutput } from '../codex-exec-protocol'
export { parseCodexOutput } from '../codex-exec-protocol'
import type { AIConnector } from './ai-connector'

export class CodexCliConnector implements AIConnector {
  readonly transport = 'codex-cli' as const

  constructor(private readonly runner: SecureProcessRunnerLike) {}

  async ask(request: AIRequest, context: AIConnectorContext): Promise<AIResponse> {
    if (request.images.length) throw new AIError('UNSUPPORTED_CAPABILITY', 'Codex CLI image input has not been verified in Knowex. Switch to an image-capable cloud connection.')
    if (!context.connection.executablePath) throw new AIError('LOCAL_TOOL_INVALID_PATH', 'Choose a Codex CLI executable before asking a question.')
    const execHelp = await this.readExecHelp(context.connection.executablePath, context.signal)

    const workdir = createIsolatedCliWorkdir()
    try {
      const args = buildCodexExecArgs(execHelp, context.connection.model, context.connection.reasoningEffort, request.instructionOnly)
      const result = await this.runner.run({
        executablePath: context.connection.executablePath,
        args,
        cwd: workdir,
        stdin: serializeCliPrompt(request),
        timeoutMs: context.connection.timeoutMs,
        maxOutputBytes: 1_000_000,
        signal: context.signal
      })
      if (result.exitCode !== 0) throw mapCliExit(result.stderr || result.stdout)
      const text = parseCodexOutput(result.stdout)
      if (!text.trim()) throw new AIError('LOCAL_TOOL_EMPTY_OUTPUT', 'Codex CLI returned no answer text.')
      return { text }
    } finally {
      await cleanupCliWorkdir(workdir)
    }
  }

  private async readExecHelp(executablePath: string, signal?: AbortSignal): Promise<string> {
    const workdir = createIsolatedCliWorkdir()
    try {
      const result = await this.runner.run({
        executablePath,
        args: ['exec', '--help'],
        cwd: workdir,
        timeoutMs: 10_000,
        maxOutputBytes: 200_000,
        signal
      })
      if (result.exitCode !== 0) throw mapCliExit(result.stderr || result.stdout)
      return `${result.stdout}\n${result.stderr}`
    } catch (error) {
      if (error instanceof AIError) throw error
      throw new AIError('LOCAL_TOOL_LAUNCH_FAILED', 'Codex CLI exec help could not be read.', { cause: error })
    } finally {
      await cleanupCliWorkdir(workdir)
    }
  }
}
