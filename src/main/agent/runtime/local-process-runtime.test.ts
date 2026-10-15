/** Disposable child-process checks for argument safety and owned lifecycle.
 * Inject a pure environment to keep OS proxy discovery out of timing tests. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { NodeLocalProcessRuntime } from './local-process-runtime'
import { createSafeProcessEnv } from '../../ai/local-tool-environment'
import { buildWindowsTaskkillArgs } from './process-tree'
import { createProcessDiagnostics, redactText } from './process-redaction'

const tempDirs: string[] = []

async function makeScript(source: string): Promise<{ dir: string; script: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-agent-runtime-'))
  tempDirs.push(dir)
  const script = join(dir, 'script.js')
  await writeFile(script, source, 'utf8')
  return { dir, script }
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('NodeLocalProcessRuntime', () => {
  it('uses argv/stdin without shell interpolation and keeps diagnostics redacted', async () => {
    const { dir, script } = await makeScript(`
      process.stdin.on('data', value => process.stdout.write(process.argv.slice(2).join('|') + ':' + value.toString()));
    `)
    const proc = await new NodeLocalProcessRuntime(createSafeProcessEnv).spawn(process.execPath, [script, 'hello && ignored'], {
      cwd: dir,
      stdin: 'prompt with sk-secret1234567890',
      timeoutMs: 5_000,
      diagnosticProvider: 'test'
    })

    const exit = await proc.wait()

    expect(exit.exitCode).toBe(0)
    expect(exit.stdoutTail).toContain('hello && ignored')
    expect(exit.stdoutTail).toContain('[redacted]')
    expect(proc.diagnostics()).toMatchObject({ provider: 'test', argCount: 2, promptByteCount: expect.any(Number) })
    expect(JSON.stringify(proc.diagnostics())).not.toContain('prompt with')
  })

  it('reports timeout and cancellation with bounded cleanup', async () => {
    const { dir, script } = await makeScript('setTimeout(() => {}, 10000)')
    const runtime = new NodeLocalProcessRuntime(createSafeProcessEnv)
    const timed = await runtime.spawn(process.execPath, [script], { cwd: dir, timeoutMs: 20 })
    await expect(timed.wait()).resolves.toMatchObject({ timedOut: true })

    const controller = new AbortController()
    const cancelled = await runtime.spawn(process.execPath, [script], { cwd: dir, signal: controller.signal })
    controller.abort()
    await expect(cancelled.wait()).resolves.toMatchObject({ cancelled: true })
    await expect(cancelled.kill()).resolves.toBeUndefined()
  })

  it('builds Windows taskkill argv and redacts obvious secrets', () => {
    expect(buildWindowsTaskkillArgs(1234)).toEqual(['/PID', '1234', '/T', '/F'])
    expect(redactText('Authorization: Bearer abc token=hidden sk-secret1234567890')).not.toContain('hidden')
    expect(redactText('TOP_SECRET_PROMPT_123 api_key=AUTH_TOKEN_SENTINEL sk-secret-example123')).not.toContain('AUTH_TOKEN_SENTINEL')
    expect(createProcessDiagnostics({
      executablePath: 'C:\\Tools\\codex.exe',
      args: ['exec', '--model', 'gpt-5', '--sandbox', 'read-only'],
      stdin: 'very private prompt'
    })).toEqual(expect.objectContaining({
      argCount: 5,
      flags: ['--model', '--sandbox'],
      promptByteCount: expect.any(Number)
    }))
  })
})
