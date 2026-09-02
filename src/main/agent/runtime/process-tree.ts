import { spawn } from 'node:child_process'

export interface ProcessTreeKillOptions {
  force?: boolean
  timeoutMs?: number
  platform?: NodeJS.Platform
}

export function buildWindowsTaskkillArgs(pid: number, force = true): string[] {
  const args = ['/PID', String(pid), '/T']
  if (force) args.push('/F')
  return args
}

export async function killProcessTree(pid: number | undefined, options: ProcessTreeKillOptions = {}): Promise<void> {
  if (!pid || pid <= 0) return
  const platform = options.platform ?? process.platform
  const timeoutMs = options.timeoutMs ?? 2_000
  if (platform === 'win32') {
    await runTaskkill(pid, options.force ?? true, timeoutMs)
    return
  }
  await killPosixProcessGroup(pid, options.force ?? false)
}

async function runTaskkill(pid: number, force: boolean, timeoutMs: number): Promise<void> {
  await new Promise<void>((resolve) => {
    const taskkill = spawn('taskkill.exe', buildWindowsTaskkillArgs(pid, force), { shell: false, stdio: 'ignore' })
    const timeout = setTimeout(() => {
      taskkill.kill()
      resolve()
    }, timeoutMs)
    timeout.unref()
    taskkill.on('error', () => {
      clearTimeout(timeout)
      resolve()
    })
    taskkill.on('close', () => {
      clearTimeout(timeout)
      resolve()
    })
  })
}

async function killPosixProcessGroup(pid: number, force: boolean): Promise<void> {
  const signal: NodeJS.Signals = force ? 'SIGKILL' : 'SIGTERM'
  try {
    process.kill(-pid, signal)
  } catch {
    try {
      process.kill(pid, signal)
    } catch {
      // Already exited or inaccessible; cleanup is intentionally idempotent.
    }
  }
}
