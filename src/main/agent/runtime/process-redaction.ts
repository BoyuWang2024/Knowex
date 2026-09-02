import { Buffer } from 'node:buffer'
import type { ProcessDiagnostics } from '../core/agent-types'

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{8,}\b/g,
  /\b(?:api[_-]?key|token|secret|authorization)\s*[:=]\s*\S+/gi,
  /Bearer\s+\S+/gi
]

export function redactText(value: string): string {
  return SECRET_PATTERNS.reduce((text, pattern) => text.replace(pattern, '[redacted]'), value)
}

export function createProcessDiagnostics(input: {
  provider?: string
  executablePath: string
  args: readonly string[]
  stdin?: string
  exitCode?: number | null
  signal?: NodeJS.Signals | null
  durationMs?: number
}): ProcessDiagnostics {
  return {
    provider: input.provider,
    executablePath: redactText(input.executablePath),
    argCount: input.args.length,
    flags: input.args.filter((arg) => /^--?[A-Za-z][\w-]*$/.test(arg)),
    promptByteCount: input.stdin ? Buffer.byteLength(input.stdin, 'utf8') : 0,
    exitCode: input.exitCode,
    signal: input.signal,
    durationMs: input.durationMs
  }
}

export class BoundedTextBuffer {
  private value = ''
  constructor(private readonly maxBytes: number) {}

  append(chunk: string): void {
    this.value = redactText(`${this.value}${chunk}`)
    while (Buffer.byteLength(this.value, 'utf8') > this.maxBytes) this.value = this.value.slice(Math.ceil(this.value.length / 4))
  }

  text(): string {
    return this.value
  }
}
