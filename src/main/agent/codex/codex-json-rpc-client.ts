import { once } from 'node:events'
import type { OwnedProcess } from '../core/agent-types'

interface JsonRpcRequest {
  id: number
  method: string
  params?: unknown
}

interface JsonRpcNotification {
  method: string
  params?: unknown
}

interface Pending {
  resolve(value: unknown): void
  reject(error: Error): void
  timeout: NodeJS.Timeout
}

export interface CodexJsonRpcClientOptions {
  requestTimeoutMs?: number
  maxPending?: number
  onNotification?: (method: string, params: unknown) => void
  onServerRequest?: (method: string, params: unknown) => void
  onProtocolError?: (error: Error) => void
}

export class CodexJsonRpcClient {
  private nextId = 1
  private readonly pending = new Map<number, Pending>()
  private readonly requestTimeoutMs: number
  private readonly maxPending: number
  private closed = false
  private pumpDone: Promise<void>

  constructor(private readonly process: OwnedProcess, private readonly options: CodexJsonRpcClientOptions = {}) {
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15_000
    this.maxPending = options.maxPending ?? 32
    this.pumpDone = this.pumpStdout()
    void process.wait().then(
      () => this.rejectAll(new Error('Codex app-server exited before completing pending JSON-RPC requests.')),
      (error: unknown) => this.handleProtocolError(error instanceof Error ? error : new Error(String(error)))
    )
  }

  async request(method: string, params?: unknown): Promise<unknown> {
    if (this.closed) throw new Error('Codex JSON-RPC client is closed.')
    if (this.pending.size >= this.maxPending) throw new Error('Too many pending Codex JSON-RPC requests.')
    const id = this.nextId++
    const message: JsonRpcRequest = params === undefined ? { id, method } : { id, method, params }
    const result = new Promise<unknown>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Codex JSON-RPC request timed out: ${method}`))
      }, this.requestTimeoutMs)
      timeout.unref()
      this.pending.set(id, { resolve, reject, timeout })
    })
    this.write(message)
    return result
  }

  notify(method: string, params?: unknown): void {
    this.write(params === undefined ? { method } : { method, params })
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    await this.process.terminate('json-rpc-close')
    await this.pumpDone.catch(() => undefined)
    this.rejectAll(new Error('Codex JSON-RPC client closed.'))
  }

  private write(message: JsonRpcRequest | JsonRpcNotification): void {
    this.process.stdin.write(`${JSON.stringify(message)}\n`, 'utf8')
  }

  private async pumpStdout(): Promise<void> {
    let buffer = ''
    this.process.stdout.setEncoding('utf8')
    this.process.stdout.on('data', (chunk: string) => {
      buffer += chunk
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) if (line.trim()) this.handleLine(line)
    })
    await Promise.race([once(this.process.stdout, 'end'), once(this.process.stdout, 'error')]).catch((error: unknown) => {
      this.handleProtocolError(error instanceof Error ? error : new Error(String(error)))
    })
    if (buffer.trim()) this.handleLine(buffer)
  }

  private handleLine(line: string): void {
    let message: unknown
    try {
      message = JSON.parse(line)
    } catch {
      this.handleProtocolError(new Error('Codex app-server returned malformed JSON-RPC output.'))
      return
    }
    if (!message || typeof message !== 'object') return
    const item = message as Record<string, unknown>
    if (typeof item.id === 'number' && ('result' in item || 'error' in item)) {
      const pending = this.pending.get(item.id)
      if (!pending) return
      clearTimeout(pending.timeout)
      this.pending.delete(item.id)
      if ('error' in item) pending.reject(new Error(JSON.stringify(item.error)))
      else pending.resolve(item.result)
      return
    }
    if (typeof item.id === 'number' && typeof item.method === 'string') {
      this.options.onServerRequest?.(item.method, item.params)
      this.process.stdin.write(`${JSON.stringify({ id: item.id, error: { code: -32601, message: 'Knowex does not implement interactive Codex server requests in Phase 1.' } })}\n`, 'utf8')
      this.rejectAll(new Error(`Codex app-server requested unsupported client action: ${item.method}`))
      return
    }
    if (typeof item.method === 'string') this.options.onNotification?.(item.method, item.params)
  }

  private rejectAll(error: Error): void {
    if (this.pending.size === 0) return
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timeout)
      pending.reject(error)
      this.pending.delete(id)
    }
  }

  private handleProtocolError(error: Error): void {
    this.options.onProtocolError?.(error)
    this.rejectAll(error)
  }
}
