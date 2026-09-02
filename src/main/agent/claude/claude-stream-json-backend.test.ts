import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { ClaudeStreamJsonBackend, parseJsonLines } from './claude-stream-json-backend'
import { mapClaudeStreamEvent } from './claude-event-mapper'
import type { LocalProcessRuntime, LocalProcessExit, OwnedProcess, ProcessDiagnostics } from '../core/agent-types'
import type { SecureProcessRunnerLike } from '../../ai/secure-process-runner'

describe('Claude stream-json backend', () => {
  it('parses chunked JSONL and maps text, thinking, tools, final usage, and sessions', async () => {
    const lines: string[] = []
    const stream = new PassThrough()
    const done = parseJsonLines(stream, (line) => lines.push(line))
    stream.write('{"type":"content_block_delta","delta":{"text":"he')
    stream.write('llo"}}\n{"type":"result","result":"hello","session_id":"s1","usage":{"input_tokens":3')
    stream.end(',"output_tokens":4}}\n')
    await done

    expect(lines).toHaveLength(2)
    expect(mapClaudeStreamEvent(JSON.parse(lines[0])).events).toEqual([{ type: 'text', content: 'hello' }])
    expect(mapClaudeStreamEvent({ type: 'content_block_delta', delta: { thinking: 'why' } }).events).toEqual([{ type: 'thinking', content: 'why' }])
    expect(mapClaudeStreamEvent({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', id: 't1', input: { file: 'x' } }] } }).events).toEqual([{ type: 'tool-use', tool: 'Read', callId: 't1', input: { file: 'x' } }])
    expect(mapClaudeStreamEvent(JSON.parse(lines[1])).result).toEqual({ output: 'hello', sessionId: 's1', usage: { inputTokens: 3, outputTokens: 4, cacheReadTokens: undefined, cacheWriteTokens: undefined } })
  })

  it('uses final result as authoritative so streamed text is not duplicated', async () => {
    const proc = new MockOwnedProcess()
    const runtime: LocalProcessRuntime = { spawn: vi.fn(async () => proc) }
    const runner: SecureProcessRunnerLike = {
      run: vi.fn(async () => ({ stdout: 'Claude -p --output-format json stream-json --no-session-persistence --tools <tools...>', stderr: '', exitCode: 0, signal: null, durationMs: 1 }))
    }
    const backend = new ClaudeStreamJsonBackend(runtime, runner)
    const session = await backend.execute({ provider: 'claude-code', executablePath: 'C:\\Tools\\claude.exe', prompt: 'secret prompt' }, {})

    proc.stdout.write('{"type":"content_block_delta","delta":{"text":"draft"}}\n')
    proc.stdout.write('{"type":"result","result":"final"}\n')
    proc.stdout.end()
    proc.resolveExit({ exitCode: 0, signal: null, durationMs: 1, timedOut: false, cancelled: false, stdoutTail: '', stderrTail: '' })

    await expect(session.result).resolves.toMatchObject({ status: 'completed', output: 'final' })
    const spawnArgs = vi.mocked(runtime.spawn).mock.calls[0][1]
    expect(spawnArgs).toContain('stream-json')
    expect(spawnArgs.join(' ')).not.toContain('secret prompt')
  })

  it('falls back before invocation when stream-json is unsupported and fails closed for permission requests', async () => {
    const fallbackRunner: SecureProcessRunnerLike = {
      run: vi.fn(async ({ args }) => args.join(' ') === '--help'
        ? { stdout: 'Claude -p --output-format json', stderr: '', exitCode: 0, signal: null, durationMs: 1 }
        : { stdout: JSON.stringify({ result: 'legacy' }), stderr: '', exitCode: 0, signal: null, durationMs: 1 })
    }
    const fallback = await new ClaudeStreamJsonBackend({ spawn: vi.fn() }, fallbackRunner).execute({ provider: 'claude-code', executablePath: 'C:\\Tools\\claude.exe', prompt: 'prompt' }, {})
    await expect(fallback.result).resolves.toMatchObject({ output: 'legacy' })

    expect(mapClaudeStreamEvent({ type: 'permission_request', request: { tool: 'Bash' } })).toMatchObject({ permissionRequest: true })
  })
})

class MockOwnedProcess implements OwnedProcess {
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly pid = 123
  private resolveWait!: (exit: LocalProcessExit) => void
  private readonly waitPromise = new Promise<LocalProcessExit>((resolve) => {
    this.resolveWait = resolve
  })

  wait(): Promise<LocalProcessExit> {
    return this.waitPromise
  }

  async terminate(): Promise<void> {
    this.stdout.end()
    this.stderr.end()
  }

  async kill(): Promise<void> {
    await this.terminate()
  }

  diagnostics(): ProcessDiagnostics {
    return { executablePath: 'C:\\Tools\\claude.exe', argCount: 0, flags: [], promptByteCount: 0 }
  }

  resolveExit(exit: LocalProcessExit): void {
    this.resolveWait(exit)
  }
}
