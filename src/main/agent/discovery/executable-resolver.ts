/** Capability probes for local agent backends; probing observes the caller's
 * cancellation so stopping a request does not wait for a separate help timeout. */
import type { SecureProcessRunnerLike } from '../../ai/secure-process-runner'

export interface CapabilityProbeResult {
  ok: boolean
  text: string
}

export async function probeHelp(input: {
  runner: SecureProcessRunnerLike
  executablePath: string
  args: string[]
  cwd: string
  timeoutMs?: number
  maxOutputBytes?: number
  signal?: AbortSignal
}): Promise<CapabilityProbeResult> {
  const result = await input.runner.run({
    executablePath: input.executablePath,
    args: input.args,
    cwd: input.cwd,
    timeoutMs: input.timeoutMs ?? 10_000,
    maxOutputBytes: input.maxOutputBytes ?? 300_000,
    signal: input.signal
  })
  return {
    ok: result.exitCode === 0,
    text: `${result.stdout}\n${result.stderr}`
  }
}

export function supportsFlag(help: string, flag: string): boolean {
  return new RegExp(`(^|\\s)${escapeRegExp(flag)}\\b`).test(help)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
