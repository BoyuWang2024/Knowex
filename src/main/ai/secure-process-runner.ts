/** Runs owned CLI processes without a shell. I/O decoding preserves UTF-8
 * boundaries, limits are byte based, and aborted calls must never launch tools. */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import { constants } from 'node:fs'
import { access, mkdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { AIError } from './ai-errors'
import { createLocalToolEnvironment, type LocalToolEnvironmentFactory } from './local-tool-environment'
export { createSafeProcessEnv } from './local-tool-environment'

const DEFAULT_TIMEOUT_MS = 90_000
const DEFAULT_MAX_OUTPUT_BYTES = 1_000_000

export interface SecureProcessRunInput {
  executablePath: string
  args: string[]
  cwd: string
  stdin?: string
  timeoutMs?: number
  maxOutputBytes?: number
  env?: NodeJS.ProcessEnv
  signal?: AbortSignal
}

export interface SecureProcessResult {
  stdout: string
  stderr: string
  exitCode: number | null
  signal: NodeJS.Signals | null
  durationMs: number
}

export interface SecureProcessRunnerLike {
  run(input: SecureProcessRunInput): Promise<SecureProcessResult>
}

export class SecureProcessRunner implements SecureProcessRunnerLike {
  private readonly children = new Set<ChildProcessWithoutNullStreams>()
  constructor(private readonly createEnvironment: LocalToolEnvironmentFactory = createLocalToolEnvironment) {}

  async run(input: SecureProcessRunInput): Promise<SecureProcessResult> {
    assertNotCancelled(input.signal)
    const started = Date.now()
    const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS
    const maxOutputBytes = input.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES
    const executablePath = input.executablePath.trim()
    if (!isSafeExecutablePath(executablePath)) throw new AIError('UNSAFE_EXECUTABLE_PATH', 'The executable path is not safe to run.')
    await assertExecutableFile(executablePath)
    await mkdir(input.cwd, { recursive: true })
    assertNotCancelled(input.signal)
    const env = await this.createEnvironment(input.env)
    assertNotCancelled(input.signal)
    const remainingMs = timeoutMs - (Date.now() - started)
    if (remainingMs <= 0) throw new AIError('LOCAL_TOOL_TIMEOUT', 'The local AI tool timed out.')

    return new Promise<SecureProcessResult>((resolve, reject) => {
      let stdout = ''
      let stderr = ''
      let outputBytes = 0
      let settled = false
      let timedOut = false
      let outputTooLarge = false
      let cancelled = false
      const stdoutDecoder = new StringDecoder('utf8')
      const stderrDecoder = new StringDecoder('utf8')

      const child = spawn(executablePath, input.args, {
        shell: false,
        windowsHide: true,
        cwd: input.cwd,
        env
      })
      this.children.add(child)

      const finish = (callback: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        input.signal?.removeEventListener('abort', onAbort)
        this.children.delete(child)
        callback()
      }

      const stopChild = (): void => {
        if (!child.killed) child.kill()
        windowedKill(child)
      }

      const timeout = setTimeout(() => {
        timedOut = true
        stopChild()
      }, remainingMs)

      const onAbort = (): void => {
        cancelled = true
        stopChild()
      }
      input.signal?.addEventListener('abort', onAbort, { once: true })
      if (input.signal?.aborted) onAbort()

      child.on('error', (error) => {
        finish(() => reject(new AIError('LOCAL_TOOL_LAUNCH_FAILED', 'The local AI tool could not be started.', { cause: error })))
      })

      const capture = (chunk: Buffer, target: 'stdout' | 'stderr'): void => {
        outputBytes += chunk.byteLength
        const text = (target === 'stdout' ? stdoutDecoder : stderrDecoder).write(chunk)
        if (target === 'stdout') stdout += text
        else stderr += text
        if (outputBytes > maxOutputBytes && !outputTooLarge) {
          outputTooLarge = true
          stopChild()
        }
      }

      child.stdout.on('data', (chunk: Buffer) => capture(chunk, 'stdout'))
      child.stderr.on('data', (chunk: Buffer) => capture(chunk, 'stderr'))
      // Early CLI failure can close stdin while a long prompt is still writing.
      // EPIPE is expected in that case; the exit/stderr conveys the actual error.
      child.stdin.on('error', (error: NodeJS.ErrnoException) => {
        if (isClosedStdinError(error)) return
        stopChild()
        finish(() => reject(new AIError('LOCAL_TOOL_LAUNCH_FAILED', 'The local AI tool could not receive the request.', { cause: error })))
      })
      if (input.stdin !== undefined) child.stdin.end(input.stdin, 'utf8')
      else child.stdin.end()

      child.on('close', (exitCode, signal) => {
        stdout = stripAnsi(stdout + stdoutDecoder.end())
        stderr = stripAnsi(stderr + stderrDecoder.end())
        finish(() => {
          if (cancelled) reject(new AIError('REQUEST_CANCELLED', 'The AI request was cancelled.'))
          else if (timedOut) reject(new AIError('LOCAL_TOOL_TIMEOUT', 'The local AI tool timed out.'))
          else if (outputTooLarge) reject(new AIError('LOCAL_TOOL_OUTPUT_TOO_LARGE', 'The local AI tool produced too much output.'))
          else resolve({ stdout, stderr, exitCode, signal, durationMs: Date.now() - started })
        })
      })
    })
  }
}

export function createIsolatedCliWorkdir(root = tmpdir()): string {
  return join(root, 'knowex-ai-cli', randomUUID())
}

export async function cleanupCliWorkdir(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true })
}

export async function assertExecutableFile(executablePath: string): Promise<void> {
  const info = await stat(executablePath).catch((error: unknown) => {
    throw new AIError('LOCAL_TOOL_INVALID_PATH', 'The local AI tool path does not exist.', { cause: error })
  })
  if (!info.isFile()) throw new AIError('LOCAL_TOOL_INVALID_PATH', 'The local AI tool path must be a file.')
  if (!isExpectedExecutableFile(executablePath)) throw new AIError('LOCAL_TOOL_INVALID_PATH', 'The local AI tool path must point to an executable file.')
  await access(executablePath, constants.F_OK).catch((error: unknown) => {
    throw new AIError('LOCAL_TOOL_INVALID_PATH', 'The local AI tool path is not accessible.', { cause: error })
  })
}

export function isSafeExecutablePath(value: string): boolean {
  if (!value || /[\n\r]/.test(value)) return false
  if (/[;&|`<>]/.test(value)) return false
  if (/\s--?[\w-]+/.test(value)) return false
  return basename(value).trim().length > 0
}

export function isExpectedExecutableFile(value: string): boolean {
  return /\.exe$/i.test(value)
}

export function stripAnsi(value: string): string {
  return value.replace(/\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, '')
}

/** Shared by buffered and streaming runtimes: early CLI exit may close stdin
 * before a prompt finishes, so its exit status must remain the primary error. */
export function isClosedStdinError(error: NodeJS.ErrnoException): boolean {
  // Windows/libuv can report a closed child pipe as write EOF instead of EPIPE.
  return error.code === 'EPIPE' || error.code === 'ERR_STREAM_DESTROYED' || error.code === 'EOF'
}

function windowedKill(child: ChildProcessWithoutNullStreams): void {
  setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }, 1_500).unref()
}

function assertNotCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AIError('REQUEST_CANCELLED', 'The AI request was cancelled.')
}
