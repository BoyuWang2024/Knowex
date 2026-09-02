import type { SecureProcessRunnerLike } from '../../ai/secure-process-runner'

export async function probeVersion(input: {
  runner: SecureProcessRunnerLike
  executablePath: string
  cwd: string
  timeoutMs?: number
}): Promise<string | undefined> {
  const result = await input.runner.run({
    executablePath: input.executablePath,
    args: ['--version'],
    cwd: input.cwd,
    timeoutMs: input.timeoutMs ?? 5_000,
    maxOutputBytes: 50_000
  })
  return result.exitCode === 0 ? `${result.stdout}${result.stderr}`.trim() : undefined
}
