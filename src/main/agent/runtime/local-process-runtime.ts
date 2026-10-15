/** Owns streaming local agents and bounded shutdown. Network configuration is
 * shared with SecureProcessRunner; cancellation must prevent a late launch.
 * Diagnostic tails preserve UTF-8 chunks and own early stdin-close failures. */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import { mkdir } from 'node:fs/promises'
import type { LocalProcessExit, LocalProcessOptions, LocalProcessRuntime, OwnedProcess, ProcessDiagnostics } from '../core/agent-types'
import { assertExecutableFile, isClosedStdinError, isSafeExecutablePath, stripAnsi } from '../../ai/secure-process-runner'
import { createLocalToolEnvironment, type LocalToolEnvironmentFactory } from '../../ai/local-tool-environment'
import { AIError } from '../../ai/ai-errors'
import { BoundedTextBuffer, createProcessDiagnostics } from './process-redaction'
import { killProcessTree } from './process-tree'

const DEFAULT_TIMEOUT_MS = 90_000
const DEFAULT_TAIL_BYTES = 200_000

export class NodeLocalProcessRuntime implements LocalProcessRuntime {
  constructor(private readonly createEnvironment: LocalToolEnvironmentFactory = createLocalToolEnvironment) {}

  async spawn(executable: string, args: readonly string[], options: LocalProcessOptions): Promise<OwnedProcess> {
    assertNotCancelled(options.signal)
    const started = Date.now()
    const executablePath = executable.trim()
    if (!isSafeExecutablePath(executablePath)) throw new AIError('UNSAFE_EXECUTABLE_PATH', 'The executable path is not safe to run.')
    await assertExecutableFile(executablePath)
    await mkdir(options.cwd, { recursive: true })
    assertNotCancelled(options.signal)
    const env = await this.createEnvironment(options.env)
    assertNotCancelled(options.signal)
    const remainingMs = (options.timeoutMs ?? DEFAULT_TIMEOUT_MS) - (Date.now() - started)
    if (remainingMs <= 0) throw new AIError('LOCAL_TOOL_TIMEOUT', 'The local AI tool timed out.')
    const stdoutTail = new BoundedTextBuffer(options.maxStdoutBytes ?? DEFAULT_TAIL_BYTES)
    const stderrTail = new BoundedTextBuffer(options.maxStderrBytes ?? DEFAULT_TAIL_BYTES)
    const child = spawn(executablePath, [...args], {
      shell: false,
      windowsHide: true,
      cwd: options.cwd,
      env,
      detached: process.platform !== 'win32'
    })
    return new NodeOwnedProcess(child, {
      provider: options.diagnosticProvider,
      executablePath,
      args,
      stdin: options.stdin,
      started,
      timeoutMs: remainingMs,
      signal: options.signal,
      stdoutTail,
      stderrTail
    })
  }
}

function assertNotCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AIError('REQUEST_CANCELLED', 'The AI request was cancelled.')
}

class NodeOwnedProcess implements OwnedProcess {
  private readonly waitPromise: Promise<LocalProcessExit>
  private settled = false
  private timedOut = false
  private cancelled = false
  private lastExitCode?: number | null
  private lastSignal?: NodeJS.Signals | null
  private lastDurationMs?: number
  readonly pid?: number
  readonly stdin
  readonly stdout
  readonly stderr

  constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly options: {
      provider?: string
      executablePath: string
      args: readonly string[]
      stdin?: string
      started: number
      timeoutMs: number
      signal?: AbortSignal
      stdoutTail: BoundedTextBuffer
      stderrTail: BoundedTextBuffer
    }
  ) {
    this.pid = child.pid
    this.stdin = child.stdin
    this.stdout = child.stdout
    this.stderr = child.stderr
    this.waitPromise = this.createWaitPromise()
    for (const [stream, tail] of [[child.stdout, options.stdoutTail], [child.stderr, options.stderrTail]] as const) {
      const decoder = new StringDecoder('utf8')
      // Protocol readers may opt into decoded strings on the same stream.
      stream.on('data', (chunk: Buffer | string) => tail.append(stripAnsi(typeof chunk === 'string' ? chunk : decoder.write(chunk))))
      stream.on('end', () => tail.append(stripAnsi(decoder.end())))
    }
    if (options.stdin !== undefined) child.stdin.end(options.stdin, 'utf8')
  }

  wait(): Promise<LocalProcessExit> {
    return this.waitPromise
  }

  async terminate(_reason?: string): Promise<void> {
    await this.stop(false)
  }

  async kill(_reason?: string): Promise<void> {
    await this.stop(true)
  }

  diagnostics(): ProcessDiagnostics {
    return createProcessDiagnostics({
      provider: this.options.provider,
      executablePath: this.options.executablePath,
      args: this.options.args,
      stdin: this.options.stdin,
      exitCode: this.lastExitCode,
      signal: this.lastSignal,
      durationMs: this.lastDurationMs
    })
  }

  private createWaitPromise(): Promise<LocalProcessExit> {
    return new Promise<LocalProcessExit>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.timedOut = true
        void this.kill('timeout')
      }, this.options.timeoutMs)
      timeout.unref()

      const onAbort = (): void => {
        this.cancelled = true
        void this.kill('cancelled')
      }
      this.options.signal?.addEventListener('abort', onAbort, { once: true })
      if (this.options.signal?.aborted) onAbort()

      this.child.on('error', (error) => {
        clearTimeout(timeout)
        this.options.signal?.removeEventListener('abort', onAbort)
        this.settled = true
        reject(new AIError('LOCAL_TOOL_LAUNCH_FAILED', 'The local AI tool could not be started.', { cause: error }))
      })

      // Keep the actual exit code/stderr for expected early tool failures.
      // Unexpected input failures stop the owned child and reject its wait.
      this.child.stdin.on('error', (error: NodeJS.ErrnoException) => {
        if (isClosedStdinError(error)) return
        clearTimeout(timeout)
        this.options.signal?.removeEventListener('abort', onAbort)
        void this.kill('stdin-error').catch(() => undefined)
        reject(new AIError('LOCAL_TOOL_LAUNCH_FAILED', 'The local AI tool could not receive the request.', { cause: error }))
      })

      this.child.on('close', (exitCode, signal) => {
        clearTimeout(timeout)
        this.options.signal?.removeEventListener('abort', onAbort)
        this.settled = true
        this.lastExitCode = exitCode
        this.lastSignal = signal
        this.lastDurationMs = Date.now() - this.options.started
        resolve({
          exitCode,
          signal,
          durationMs: this.lastDurationMs,
          timedOut: this.timedOut,
          cancelled: this.cancelled,
          stdoutTail: this.options.stdoutTail.text(),
          stderrTail: this.options.stderrTail.text()
        })
      })
    })
  }

  private async stop(force: boolean): Promise<void> {
    if (this.settled) return
    if (!this.child.killed) this.child.kill(force ? 'SIGKILL' : 'SIGTERM')
    await killProcessTree(this.pid, { force, timeoutMs: 2_000 })
  }
}
