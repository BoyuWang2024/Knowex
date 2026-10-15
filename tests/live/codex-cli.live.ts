/** Real Codex smoke check through Knowex's production discovery and connector.
 * No credentials are read by the test, and no project task is delegated. */
import { expect, it } from 'vitest'
import { LocalToolDetectionService } from '../../src/main/ai/local-tool-detection-service'
import { SecureProcessRunner, cleanupCliWorkdir, createIsolatedCliWorkdir } from '../../src/main/ai/secure-process-runner'
import { AgentBackedAIConnector } from '../../src/main/ai/connectors/agent-backed-ai-connector'
import { CodexAppServerBackend } from '../../src/main/agent/codex/codex-app-server-backend'
import { LocalAgentRuntime } from '../../src/main/agent/runtime/local-agent-runtime'
import { NodeLocalProcessRuntime } from '../../src/main/agent/runtime/local-process-runtime'

it('detects the signed-in CLI and obtains a synthetic answer through the production connector', async () => {
  const runner = new SecureProcessRunner()
  const detection = await new LocalToolDetectionService(runner).detect('codex')
  expect(detection.status, JSON.stringify(detection)).toBe('available')
  expect(detection.executablePath).toBeTruthy()
  const cwd = createIsolatedCliWorkdir()
  try {
    const login = await runner.run({ executablePath: detection.executablePath!, args: ['login', 'status'], cwd, timeoutMs: 10_000 })
    expect(login.exitCode).toBe(0)
    const runtime = new LocalAgentRuntime()
    runtime.register('codex', new CodexAppServerBackend(new NodeLocalProcessRuntime(), runner))
    const answer = await new AgentBackedAIConnector('codex-cli', 'codex', runtime).ask({
      systemPrompt: 'This is a connectivity test. Answer only the question. Do not use tools, access files, or delegate work.',
      evidenceText: 'Synthetic test: 2 + 3 = 5.',
      messages: [{ role: 'user', content: 'Reply with exactly {"knowex_test":"中文连接成功","sum":5} and nothing else. Do not use Markdown fences.' }],
      images: []
    }, { connection: {
      id: 'live-test', name: 'Codex live test', provider: 'codex', transport: 'codex-cli',
      executablePath: detection.executablePath, timeoutMs: 90_000,
      capabilities: { text: true, vision: false, streaming: false },
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    } })
    expect(JSON.parse(answer.text)).toEqual({ knowex_test: '中文连接成功', sum: 5 })
  } finally {
    await cleanupCliWorkdir(cwd)
  }
})
