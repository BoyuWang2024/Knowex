/** Codex app-server adapter with exec fallback; each isolated turn carries the
 * selected model/effort and retains existing read-only approval boundaries. */
import { cleanupCliWorkdir, createIsolatedCliWorkdir, type SecureProcessRunnerLike } from '../../ai/secure-process-runner'
import { mapCliExit } from '../../ai/connectors/claude-code-cli-connector'
import type { AgentExecOptions, AgentRequest, AgentSession, LocalProcessRuntime } from '../core/agent-types'
import type { LocalAgentBackend } from '../core/agent-backend'
import { createAgentSession } from '../core/agent-session'
import { probeHelp } from '../discovery/executable-resolver'
import { CodexJsonRpcClient } from './codex-json-rpc-client'
import { mapCodexNotification, type CodexTurnState } from './codex-event-mapper'
import { CodexExecBackend } from './codex-exec-backend'

export class CodexAppServerBackend implements LocalAgentBackend {
  constructor(
    private readonly processRuntime: LocalProcessRuntime,
    private readonly runner: SecureProcessRunnerLike,
    private readonly execFallback = new CodexExecBackend(runner),
    private readonly isEnabled = (): boolean => process.env.KNOWEX_EXPERIMENTAL_CODEX_APP_SERVER === '1'
  ) {}

  async execute(request: AgentRequest, options: AgentExecOptions): Promise<AgentSession> {
    // The verified image route uses exec's native attachment arguments.
    if (request.images?.length || request.instructionOnly || !this.isEnabled()) return this.execFallback.execute(request, options)
    const probeWorkdir = createIsolatedCliWorkdir()
    try {
      const help = await probeHelp({ runner: this.runner, executablePath: request.executablePath, args: ['app-server', '--help'], cwd: probeWorkdir })
      if (!help.ok) throw mapCliExit(help.text)
      if (!/\bapp-server\b/i.test(help.text) || !/\bstdio:\/\//i.test(help.text)) return this.execFallback.execute(request, options)
    } catch {
      return this.execFallback.execute(request, options)
    } finally {
      await cleanupCliWorkdir(probeWorkdir)
    }
    const controller = createAgentSession()
    void this.runAppServer(request, options, controller)
    return controller.session
  }

  private async runAppServer(request: AgentRequest, options: AgentExecOptions, controller: ReturnType<typeof createAgentSession>): Promise<void> {
    const workdir = createIsolatedCliWorkdir()
    let turnStarted = false
    let client: CodexJsonRpcClient | undefined
    try {
      const process = await this.processRuntime.spawn(request.executablePath, ['app-server', '--listen', 'stdio://'], {
        cwd: workdir,
        timeoutMs: request.timeoutMs,
        maxStdoutBytes: 1_000_000,
        maxStderrBytes: 200_000,
        signal: options.signal,
        diagnosticProvider: 'codex'
      })
      const output: string[] = []
      const state: CodexTurnState = {}
      let resolveTurn!: () => void
      let rejectTurn!: (error: Error) => void
      const turnCompleted = new Promise<void>((resolve) => {
        resolveTurn = resolve
      })
      const turnFailed = new Promise<never>((_, reject) => {
        rejectTurn = reject
      })
      client = new CodexJsonRpcClient(process, {
        onNotification: (method, params) => {
          for (const event of mapCodexNotification(method, params, state)) {
            controller.emit(event)
            if (event.type === 'text') output.push(event.content)
          }
          if (state.completed) resolveTurn()
        },
        onServerRequest: (method) => {
          const error = new Error(`Codex app-server requested unsupported client action: ${method}`)
          controller.emit({ type: 'error', error: error.message })
          rejectTurn(error)
        },
        onProtocolError: (error) => rejectTurn(error)
      })
      await client.request('initialize', { clientInfo: { name: 'knowex', title: 'Knowex', version: '0.7.0' }, capabilities: null })
      client.notify('initialized')
      const thread = await client.request('thread/start', {
        model: request.model ?? null,
        cwd: workdir,
        approvalPolicy: 'never',
        sandbox: 'read-only',
        serviceName: 'Knowex',
        ephemeral: true
      }) as { thread?: { id?: string; threadId?: string } }
      const threadId = thread.thread?.id ?? thread.thread?.threadId
      if (!threadId) throw new Error('Codex app-server did not return a thread id.')
      turnStarted = true
      await client.request('turn/start', {
        threadId,
        input: [{ type: 'text', text: request.prompt, text_elements: [] }],
        turnTrigger: 'user',
        approvalPolicy: 'never',
        cwd: workdir,
        model: request.model ?? null,
        effort: request.reasoningEffort && request.reasoningEffort !== 'default' ? request.reasoningEffort : null
      })
      const terminal = await Promise.race([
        turnCompleted.then(() => ({ kind: 'completed' as const })),
        process.wait().then((exit) => ({ kind: 'exit' as const, exit })),
        turnFailed
      ])
      if (terminal.kind === 'completed') controller.complete({ status: 'completed', output: output.join('').trim(), sessionId: state.sessionId ?? threadId, usage: state.usage })
      else if (terminal.exit.cancelled) controller.complete({ status: 'cancelled', output: '', error: 'The AI request was cancelled.', sessionId: state.sessionId })
      else if (terminal.exit.timedOut) controller.complete({ status: 'timeout', output: '', error: 'The local AI tool timed out.', sessionId: state.sessionId })
      else controller.complete({ status: 'failed', output: '', error: terminal.exit.stderrTail || 'Codex app-server exited before turn completion.', sessionId: state.sessionId ?? threadId })
      await client.close()
    } catch (error) {
      await client?.close().catch(() => undefined)
      if (!turnStarted) {
        const fallback = await this.execFallback.execute(request, options)
        await forwardSession(fallback, controller)
      } else {
        controller.complete({ status: 'failed', output: '', error: error instanceof Error ? error.message : String(error) })
      }
    } finally {
      await cleanupCliWorkdir(workdir)
    }
  }
}

async function forwardSession(source: AgentSession, controller: ReturnType<typeof createAgentSession>): Promise<void> {
  const events = (async () => {
    for await (const event of source.events) controller.emit(event)
  })()
  const result = await source.result
  await events
  controller.complete(result)
}
