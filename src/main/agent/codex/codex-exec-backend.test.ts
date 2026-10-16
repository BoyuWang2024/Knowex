/** Current production exec backend regressions: final JSON remains intact,
 * optional non-persistence is negotiated, and cancellation covers help probes. */
import { describe, expect, it, vi } from 'vitest'
import { access, readFile } from 'node:fs/promises'
import { dirname, isAbsolute } from 'node:path'
import { AIError } from '../../ai/ai-errors'
import type { SecureProcessRunInput } from '../../ai/secure-process-runner'
import { CodexExecBackend } from './codex-exec-backend'

const request = { provider: 'codex' as const, executablePath: 'C:\\Tools\\codex.exe', prompt: 'synthetic' }

describe('CodexExecBackend', () => {
  it.each(['completed', 'failed', 'cancelled', 'timeout'] as const)('passes actual PNG bytes to Codex and cleans them after %s', async status => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    let imagePath = ''
    const run = vi.fn(async (input: SecureProcessRunInput) => {
      if (input.args.includes('--help')) return { stdout: 'Usage: codex exec [OPTIONS]\n--sandbox read-only --image', stderr: '', exitCode: 0, signal: null, durationMs: 1 }
      imagePath = input.args[input.args.indexOf('--image') + 1]
      expect(isAbsolute(imagePath)).toBe(true)
      expect(dirname(imagePath)).toBe(input.cwd)
      expect(await readFile(imagePath)).toEqual(Buffer.from(dataUrl.split(',')[1], 'base64'))
      expect(input.args.slice(-2)).toEqual(['--', '-'])
      expect(input.stdin).toBe('synthetic')
      if (status === 'cancelled') throw new AIError('REQUEST_CANCELLED', 'cancelled')
      if (status === 'timeout') throw new AIError('LOCAL_TOOL_TIMEOUT', 'timeout')
      return { stdout: 'image answer', stderr: status === 'failed' ? 'model unavailable' : '', exitCode: status === 'failed' ? 1 : 0, signal: null, durationMs: 1 }
    })
    const session = await new CodexExecBackend({ run }).execute({ ...request, images: [{ mimeType: 'image/png', dataUrl }] }, {})
    expect((await session.result).status).toBe(status)
    expect(imagePath).not.toBe('')
    await vi.waitFor(async () => { await expect(access(dirname(imagePath))).rejects.toThrow() })
  })

  it('fails before sending evidence when the CLI lacks image support', async () => {
    const run = vi.fn(async () => ({ stdout: 'Usage: codex exec [OPTIONS]', stderr: '', exitCode: 0, signal: null, durationMs: 1 }))
    const session = await new CodexExecBackend({ run }).execute({ ...request, images: [{ mimeType: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }] }, {})
    expect(await session.result).toMatchObject({ status: 'failed', error: expect.stringContaining('image') })
    expect(run).toHaveBeenCalledOnce()
  })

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
