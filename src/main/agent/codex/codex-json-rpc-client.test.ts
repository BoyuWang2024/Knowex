import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { CodexJsonRpcClient } from './codex-json-rpc-client'
import type { LocalProcessExit, OwnedProcess, ProcessDiagnostics } from '../core/agent-types'

describe('CodexJsonRpcClient', () => {
  it('correlates request IDs, handles notifications, and rejects unsupported server requests', async () => {
    const proc = new MockOwnedProcess()
    const notifications = vi.fn()
    const serverRequests = vi.fn()
    const client = new CodexJsonRpcClient(proc, { onNotification: notifications, onServerRequest: serverRequests, requestTimeoutMs: 50 })
    const pending = client.request('initialize', { hello: 'world' })
    const sent = JSON.parse(proc.stdinText())

    expect(sent).toMatchObject({ id: 1, method: 'initialize' })
    expect(sent).not.toHaveProperty('jsonrpc')
    proc.stdout.write('{"jsonrpc":"2.0","method":"thread/status/changed","params":{"status":"running"}}\n')
    proc.stdout.write(`{"jsonrpc":"2.0","id":${sent.id},"result":{"ok":true}}\n`)
    await expect(pending).resolves.toEqual({ ok: true })
    expect(notifications).toHaveBeenCalledWith('thread/status/changed', { status: 'running' })

    const second = client.request('turn/start')
    proc.stdout.write('{"jsonrpc":"2.0","id":99,"method":"item/tool/requestUserInput","params":{}}\n')
    await expect(second).rejects.toThrow('unsupported client action')
    expect(serverRequests).toHaveBeenCalledWith('item/tool/requestUserInput', {})
    expect(proc.stdinText()).toContain('"code":-32601')
  })

  it('rejects malformed JSON and request timeouts without crashing', async () => {
    const malformed = new MockOwnedProcess()
    const client = new CodexJsonRpcClient(malformed, { requestTimeoutMs: 50 })
    const pending = client.request('thread/start')
    malformed.stdout.write('not-json\n')
    await expect(pending).rejects.toThrow('malformed JSON-RPC')

    const timed = new CodexJsonRpcClient(new MockOwnedProcess(), { requestTimeoutMs: 5 })
    await expect(timed.request('initialize')).rejects.toThrow('timed out')
  })
})

class MockOwnedProcess implements OwnedProcess {
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly pid = 123
  private input = ''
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
}
