/** App-server lifecycle and fallback tests keep each request on one backend. */
import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { CodexAppServerBackend } from './codex-app-server-backend'
import type { LocalProcessRuntime, LocalProcessExit, OwnedProcess, ProcessDiagnostics } from '../core/agent-types'
import type { SecureProcessRunnerLike } from '../../ai/secure-process-runner'

describe('CodexAppServerBackend', () => {
  it('uses the image-aware exec route even when experimental app-server is enabled', async () => {
    const fallback = { execute: vi.fn(async () => ({ events: [], result: Promise.resolve({ status: 'completed', output: 'image' }) })) }
    const spawn = vi.fn(), run = vi.fn()
    const request = { provider: 'codex', executablePath: 'C:\\Tools\\codex.exe', prompt: 'image', images: [{ mimeType: 'image/png' as const, dataUrl: 'synthetic' }] }
    await new CodexAppServerBackend({ spawn }, { run }, fallback as never, () => true).execute(request, {})
    expect(fallback.execute).toHaveBeenCalledWith(request, {})
    expect(spawn).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })
  it('falls back to codex exec when experimental mode is disabled or startup probing fails', async () => {
    const runner = makeRunner({
      'exec --help': { stdout: 'Usage: codex exec [OPTIONS]\n--skip-git-repo-check', stderr: '', exitCode: 0, signal: null, durationMs: 1 },
      'exec --skip-git-repo-check': { stdout: 'fallback answer', stderr: '', exitCode: 0, signal: null, durationMs: 1 }
    })
    const backend = new CodexAppServerBackend({ spawn: vi.fn() }, runner, undefined, () => false)
    const session = await backend.execute({ provider: 'codex', executablePath: 'C:\\Tools\\codex.exe', prompt: 'prompt' }, {})

    await expect(session.result).resolves.toMatchObject({ status: 'completed', output: 'fallback answer' })
    expect(vi.mocked(runner.run).mock.calls.some(([call]) => call.args[0] === 'exec' && call.args[1] !== '--help')).toBe(true)
  })

  it('runs initialize, initialized, thread/start, turn/start and completes from notifications', async () => {
    const proc = new MockOwnedProcess()
    const runtime: LocalProcessRuntime = { spawn: vi.fn(async () => proc) }
    const runner = makeRunner({
      'app-server --help': { stdout: 'codex app-server --listen stdio://', stderr: '', exitCode: 0, signal: null, durationMs: 1 }
    })
    const backend = new CodexAppServerBackend(runtime, runner, undefined, () => true)
    const session = await backend.execute({ provider: 'codex', executablePath: 'C:\\Tools\\codex.exe', prompt: 'private prompt', model: 'gpt' }, {})

    await proc.respondNext({ userAgent: 'codex', codexHome: 'x' })
    await settle()
    expect(proc.stdinText()).toContain('"method":"initialized"')
    await proc.respondNext({ thread: { id: 'thread-1' } })
    await settle()
    await proc.respondNext({ turn: { id: 'turn-1' } })
    await settle()
    proc.stdout.write('{"method":"item/agentMessage/delta","params":{"delta":"hi"}}\n')
    proc.stdout.write('{"method":"thread/tokenUsage/updated","params":{"tokenUsage":{"total":{"inputTokens":1,"outputTokens":2,"cachedInputTokens":3,"cacheWriteInputTokens":4,"totalTokens":10,"reasoningOutputTokens":0},"last":{"inputTokens":1,"outputTokens":2,"cachedInputTokens":0,"cacheWriteInputTokens":0,"totalTokens":3,"reasoningOutputTokens":0},"modelContextWindow":null}}}\n')
    proc.stdout.write('{"method":"turn/completed","params":{"threadId":"thread-1"}}\n')

    await expect(session.result).resolves.toMatchObject({ status: 'completed', output: 'hi', sessionId: 'thread-1', usage: { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 } })
    expect(vi.mocked(runtime.spawn).mock.calls[0][1]).toEqual(['app-server', '--listen', 'stdio://'])
    expect(proc.stdinText()).toContain('"approvalPolicy":"never"')
    expect(proc.stdinText()).toContain('"sandbox":"read-only"')
    expect(proc.stdinText()).not.toContain('private prompt","id"')
  })

  it('does not fall back after turn/start has been sent', async () => {
    const proc = new MockOwnedProcess()
    const runner = makeRunner({
      'app-server --help': { stdout: 'codex app-server --listen stdio://', stderr: '', exitCode: 0, signal: null, durationMs: 1 },
      'exec --help': { stdout: 'Usage: codex exec [OPTIONS]', stderr: '', exitCode: 0, signal: null, durationMs: 1 },
      exec: { stdout: 'should not run', stderr: '', exitCode: 0, signal: null, durationMs: 1 }
    })
    const backend = new CodexAppServerBackend({ spawn: vi.fn(async () => proc) }, runner, undefined, () => true)
    const session = await backend.execute({ provider: 'codex', executablePath: 'C:\\Tools\\codex.exe', prompt: 'prompt' }, {})

    await proc.respondNext({ userAgent: 'codex' })
    await settle()
    await proc.respondNext({ thread: { id: 'thread-1' } })
    await settle()
    await proc.respondNext({ turn: { id: 'turn-1' } })
    await waitForInput(proc, '"method":"turn/start"')
    proc.stdout.write('{"id":99,"method":"item/tool/requestUserInput","params":{}}\n')

    await expect(session.result).resolves.toMatchObject({ status: 'failed' })
    expect(vi.mocked(runner.run).mock.calls.some(([call]) => call.args.join(' ') === 'exec')).toBe(false)
    expect(proc.terminated).toBeGreaterThan(0)
  })

  it('fails malformed protocol output after turn/start without fallback and closes the server', async () => {
    const proc = new MockOwnedProcess()
    const runner = makeRunner({
      'app-server --help': { stdout: 'codex app-server --listen stdio://', stderr: '', exitCode: 0, signal: null, durationMs: 1 },
      'exec --help': { stdout: 'Usage: codex exec [OPTIONS]', stderr: '', exitCode: 0, signal: null, durationMs: 1 },
      exec: { stdout: 'should not run', stderr: '', exitCode: 0, signal: null, durationMs: 1 }
    })
    const backend = new CodexAppServerBackend({ spawn: vi.fn(async () => proc) }, runner, undefined, () => true)
    const session = await backend.execute({ provider: 'codex', executablePath: 'C:\\Tools\\codex.exe', prompt: 'prompt' }, {})

    await proc.respondNext({ userAgent: 'codex' })
    await settle()
    await proc.respondNext({ thread: { id: 'thread-1' } })
    await settle()
    await proc.respondNext({ turn: { id: 'turn-1' } })
    await waitForInput(proc, '"method":"turn/start"')
    proc.stdout.write('not-json\n')

    await expect(session.result).resolves.toMatchObject({ status: 'failed' })
    expect(vi.mocked(runner.run).mock.calls.some(([call]) => call.args.join(' ') === 'exec')).toBe(false)
    expect(proc.terminated).toBeGreaterThan(0)
  })
})

function makeRunner(responses: Record<string, { stdout: string; stderr: string; exitCode: number; signal: null; durationMs: number }>): SecureProcessRunnerLike {
  return {
    run: vi.fn(async ({ args }) => {
      const key = args.join(' ')
      const response = responses[key]
      if (!response) throw new Error(`unexpected runner call: ${key}`)
      return response
    })
  }
}

async function settle(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

async function waitForInput(proc: MockOwnedProcess, expected: string): Promise<void> {
  for (let index = 0; index < 20; index += 1) {
    if (proc.stdinText().includes(expected)) return
    await settle()
  }
  throw new Error(`timed out waiting for stdin: ${expected}`)
}

class MockOwnedProcess implements OwnedProcess {
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly pid = 123
  private input = ''
  terminated = 0
  private resolveWait!: (exit: LocalProcessExit) => void
  private readonly waitPromise = new Promise<LocalProcessExit>((resolve) => {
    this.resolveWait = resolve
  })

  constructor() {
    this.stdin.on('data', (chunk) => {
      this.input += chunk.toString('utf8')
    })
  }

  wait(): Promise<LocalProcessExit> {
    return this.waitPromise
  }

  async terminate(): Promise<void> {
    this.terminated += 1
    this.stdout.end()
    this.stderr.end()
    this.resolveWait({ exitCode: 0, signal: null, durationMs: 1, timedOut: false, cancelled: false, stdoutTail: '', stderrTail: '' })
  }

  async kill(): Promise<void> {
    await this.terminate()
  }

  diagnostics(): ProcessDiagnostics {
    return { executablePath: 'C:\\Tools\\codex.exe', argCount: 0, flags: [], promptByteCount: 0 }
  }

  stdinText(): string {
    return this.input
  }

  async respondNext(result: unknown): Promise<void> {
    await Promise.resolve()
    const ids = [...this.input.matchAll(/"id":(\d+)/g)].map((match) => Number(match[1]))
    const id = ids.at(-1)
    this.stdout.write(`${JSON.stringify({ id, result })}\n`)
  }
}
