/** Current production exec backend regressions: final JSON remains intact,
 * optional non-persistence is negotiated, and cancellation covers help probes. */
import { describe, expect, it, vi } from 'vitest'
import { AIError } from '../../ai/ai-errors'
import type { SecureProcessRunInput } from '../../ai/secure-process-runner'
import { CodexExecBackend } from './codex-exec-backend'

const request = { provider: 'codex' as const, executablePath: 'C:\\Tools\\codex.exe', prompt: 'synthetic' }

describe('CodexExecBackend', () => {
  it('preserves final JSON and negotiates ephemeral execution', async () => {
    const output = '{"facts":[{"claim":"偏好中文"}]}'
    const run = vi.fn(async ({ args }: SecureProcessRunInput) => ({
      stdout: args.includes('--help') ? 'Usage: codex exec [OPTIONS]\n--skip-git-repo-check --sandbox read-only --ephemeral' : output,
      stderr: '', exitCode: 0, signal: null, durationMs: 1
    }))
    const session = await new CodexExecBackend({ run }).execute(request, {})
    await expect(session.result).resolves.toMatchObject({ status: 'completed', output })
    expect(run.mock.calls[1][0].args).toEqual(['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '--ephemeral'])
  })

  it('cancels during the help probe without sending the prompt', async () => {
    const controller = new AbortController()
    const run = vi.fn(({ signal }: SecureProcessRunInput) => new Promise<never>((_, reject) => {
      signal?.addEventListener('abort', () => reject(new AIError('REQUEST_CANCELLED', 'cancelled')), { once: true })
    }))
    const session = await new CodexExecBackend({ run }).execute(request, { signal: controller.signal })
    controller.abort()
    await expect(session.result).resolves.toMatchObject({ status: 'cancelled' })
    expect(run).toHaveBeenCalledOnce()
    expect(run.mock.calls[0][0].stdin).toBeUndefined()
  })
})
