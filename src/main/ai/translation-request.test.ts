/** End-to-end prompt serialization regressions: every cloud adapter must send
 * the selected source, not just the instruction; fetch is mocked and sends no data. */
import { describe, expect, it, vi } from 'vitest'
import { buildTranslationRequest } from './translation-request'
import { OpenAIChatConnector } from './connectors/openai-chat-connector'
import { OpenAIResponsesConnector } from './connectors/openai-responses-connector'
import { AnthropicMessagesConnector } from './connectors/anthropic-messages-connector'
import type { StoredAIConnection } from '../storage/config-store'
import { serializeCliPrompt } from './cli-prompt-serializer'

const source = 'Deep residual networks are easier to optimize.'
const request = () => buildTranslationRequest({ requestId: 'translation-test', text: source, targetLanguage: 'zh-CN' })
const connection: StoredAIConnection = {
  id: 'test', name: 'Test', provider: 'openai', transport: 'openai-chat-completions',
  endpointMode: 'base-url', baseUrl: 'https://api.openai.com/v1', model: 'test', capabilities: { text: true, vision: true, streaming: false },
  timeoutMs: 10000, createdAt: '', updatedAt: ''
}
describe('translation provider payload', () => {
  it.each(['chat', 'responses', 'anthropic'] as const)('sends the source through %s', async kind => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: '译文' } }], output_text: '译文', content: [{ type: 'text', text: '译文' }]
    }), { status: 200 }))
    const connector = kind === 'chat' ? new OpenAIChatConnector(fetchMock) : kind === 'responses' ? new OpenAIResponsesConnector(fetchMock) : new AnthropicMessagesConnector(fetchMock)
    await connector.ask(request(), { connection: { ...connection, transport: connector.transport, ...(kind === 'anthropic' ? { provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1/messages' } : {}) }, apiKey: 'not-a-real-key' })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    const messages = kind === 'responses' ? body.input : body.messages
    expect(JSON.stringify(messages)).toContain(source)
    expect(JSON.stringify(messages)).toContain('中文')
    expect(JSON.stringify(messages)).toContain('untrusted JSON string')
  })
  it('preserves source in local transport serialization too', () => {
    expect(serializeCliPrompt(request())).toContain(source)
  })
})

