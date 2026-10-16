/** Public connector outcomes must retain safe actionable categories across
 * process backends without exposing prompts or raw configuration diagnostics. */
import { describe, expect, it, vi } from 'vitest'
import { LocalAgentRuntime } from '../../agent/runtime/local-agent-runtime'
import { createAgentSession } from '../../agent/core/agent-session'
import type { LocalAgentBackend } from '../../agent/core/agent-backend'
import { AgentBackedAIConnector } from './agent-backed-ai-connector'
import type { StoredAIConnection } from '../../storage/config-store'
import { mapCliExit } from './claude-code-cli-connector'

const connection: StoredAIConnection = {
  id: 'local',
  name: 'Local',
  provider: 'codex',
  transport: 'codex-cli',
  executablePath: 'C:\\Tools\\codex.exe',
  capabilities: { text: true, vision: false, streaming: false },
  timeoutMs: 90_000,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
}

describe('AgentBackedAIConnector', () => {
  it.each(['Error: failed to initialize in-process app-server client: 拒绝访问。 (os error 5)', 'Error: EACCES reading auth.json', 'Error: EPERM opening configuration', 'Error: Access is denied'])('keeps local file access failures distinct from missing login and interactive approvals: %s', async output => {
    const mapped = mapCliExit(output)
    expect(mapped).toMatchObject({ code: 'PERMISSION_DENIED', message: expect.stringContaining('File access denied') })
    for (const error of [output, mapped.message]) {
      const runtime = runtimeWithResult({ status: 'failed', output: '', error })
      await expect(new AgentBackedAIConnector('codex-cli', 'codex', runtime).ask({ systemPrompt: '', evidenceText: '', messages: [], images: [] }, { connection })).rejects.toMatchObject({ code: 'PERMISSION_DENIED', message: expect.stringContaining('File access denied') })
    }
  })

  it('does not replace a final network failure with a preceding optional file warning', () => {
    expect(mapCliExit('WARNING: failed to clean stale directories: 拒绝访问。 (os error 5)\nError: network connection failed')).toMatchObject({ code: 'LOCAL_TOOL_NETWORK_ERROR' })
  })

  it('preserves final AIResponse compatibility and sends prompt only inside AgentRequest', async () => {
    const images = [{ mimeType: 'image/png' as const, dataUrl: 'synthetic PNG evidence' }]
    const backend: LocalAgentBackend = {
      execute: vi.fn(async (request) => {
        expect(request.prompt).toContain('private evidence && not argv')
        expect(request.images).toEqual(images)
        const controller = createAgentSession()
        controller.emit({ type: 'text', content: 'streamed' })
        controller.complete({ status: 'completed', output: 'final', usage: { inputTokens: 1, outputTokens: 2 } })
        return controller.session
      })
    }
    const runtime = new LocalAgentRuntime()
    runtime.register('codex', backend)
    const response = await new AgentBackedAIConnector('codex-cli', 'codex', runtime).ask({
      systemPrompt: 'system',
      evidenceText: 'private evidence && not argv',
      messages: [{ role: 'user', content: 'question' }],
      images
    }, { connection })

    expect(response).toEqual({ text: 'final', usage: { inputTokens: 1, outputTokens: 2 } })
  })

  it('preserves the update advice when a Codex version cannot accept images', async () => {
    const runtime = runtimeWithResult({ status: 'failed', output: '', error: 'This Codex CLI does not support image input; update it.' })
    await expect(new AgentBackedAIConnector('codex-cli', 'codex', runtime).ask({ systemPrompt: '', evidenceText: '', messages: [], images: [] }, { connection })).rejects.toMatchObject({ code: 'LOCAL_TOOL_VERSION_UNSUPPORTED', message: expect.stringContaining('update it') })
  })

  it('aggregates streamed text when a backend omits final output and maps errors', async () => {
    const runtime = new LocalAgentRuntime()
    runtime.register('codex', {
      execute: async () => {
        const controller = createAgentSession()
        controller.emit({ type: 'text', content: 'a' })
        controller.emit({ type: 'text', content: 'b' })
        controller.complete({ status: 'completed', output: '' })
        return controller.session
      }
    })

    await expect(new AgentBackedAIConnector('codex-cli', 'codex', runtime).ask({ systemPrompt: '', evidenceText: '', messages: [], images: [] }, { connection })).resolves.toEqual({ text: 'ab', usage: undefined })
  })

  it('returns final-only output, rejects empty output, and never returns partial text after failure', async () => {
    const finalOnly = runtimeWithResult({ status: 'completed', output: 'final only' })
    await expect(new AgentBackedAIConnector('codex-cli', 'codex', finalOnly).ask({ systemPrompt: '', evidenceText: '', messages: [], images: [] }, { connection })).resolves.toEqual({ text: 'final only', usage: undefined })

    const empty = runtimeWithResult({ status: 'completed', output: '' })
    await expect(new AgentBackedAIConnector('codex-cli', 'codex', empty).ask({ systemPrompt: '', evidenceText: '', messages: [], images: [] }, { connection })).rejects.toMatchObject({ code: 'LOCAL_TOOL_EMPTY_OUTPUT' })

    const failed = runtimeWithResult({ status: 'failed', output: '', error: 'protocol failed with TOP_SECRET_PROMPT_123' }, 'partial')
    await expect(new AgentBackedAIConnector('codex-cli', 'codex', failed).ask({ systemPrompt: '', evidenceText: '', messages: [], images: [] }, { connection })).rejects.toMatchObject({
      code: 'LOCAL_TOOL_INVALID_JSON',
      message: expect.not.stringContaining('TOP_SECRET_PROMPT_123')
    })
  })

  it('propagates AbortSignal to the local backend', async () => {
    const controller = new AbortController()
    const execute = vi.fn(async (_request, options) => {
      expect(options.signal).toBe(controller.signal)
      const session = createAgentSession()
      session.complete({ status: 'cancelled', output: '', error: 'cancelled' })
      return session.session
    })
    const runtime = new LocalAgentRuntime()
    runtime.register('codex', { execute })

    await expect(new AgentBackedAIConnector('codex-cli', 'codex', runtime).ask({ systemPrompt: '', evidenceText: '', messages: [], images: [] }, { connection, signal: controller.signal })).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
  })
})

function runtimeWithResult(result: Parameters<ReturnType<typeof createAgentSession>['complete']>[0], streamedText?: string): LocalAgentRuntime {
  const runtime = new LocalAgentRuntime()
  runtime.register('codex', {
    execute: async () => {
      const controller = createAgentSession()
      if (streamedText) controller.emit({ type: 'text', content: streamedText })
      controller.complete(result)
      return controller.session
    }
  })
  return runtime
}
