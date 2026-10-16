/** Verifies actual connector bodies as well as immutable per-request overlays;
 * synthetic fetches never contact a cloud provider or expose real credentials. */
import { describe, expect, it, vi } from 'vitest'
import type { StoredAIConnection } from '../storage/config-store'
import { applyInferenceOptions } from './inference-options'
import { OpenAIResponsesConnector } from './connectors/openai-responses-connector'
import { OpenAIChatConnector } from './connectors/openai-chat-connector'
import { AnthropicMessagesConnector } from './connectors/anthropic-messages-connector'

const connection: StoredAIConnection = { id: 'one', name: 'one', provider: 'custom', transport: 'openai-responses', endpointMode: 'base-url', model: 'original', baseUrl: 'http://127.0.0.1:14223/v1', timeoutMs: 1000, capabilities: { text: true, vision: false, streaming: false }, createdAt: '', updatedAt: '' }
const request = { systemPrompt: 's', evidenceText: 'e', images: [], messages: [{ role: 'user' as const, content: 'q' }] }

describe('per-request inference', () => {
  it('does not mutate the saved connection or inherit from a different selected connection', () => {
    const original = { ...connection, reasoningEffort: 'high' as const }
    expect(applyInferenceOptions(original, { model: 'temporary', reasoningEffort: 'default' })).toMatchObject({ model: 'temporary', reasoningEffort: 'default' })
    expect(original).toMatchObject({ model: 'original', reasoningEffort: 'high' })
    expect(() => applyInferenceOptions(original, { connectionId: 'other' })).toThrow(/connection/)
    expect(() => applyInferenceOptions(original, { model: 'gpt-6.1-sol', reasoningEffort: 'none' })).toThrow(/effort/)
  })
  it.each([
    ['openai-responses', OpenAIResponsesConnector, { reasoning: { effort: 'high' } }, { output_text: 'ok' }],
    ['openai-chat-completions', OpenAIChatConnector, { reasoning_effort: 'high' }, { choices: [{ message: { content: 'ok' } }] }],
    ['anthropic-messages', AnthropicMessagesConnector, { output_config: { effort: 'high' } }, { content: [{ type: 'text', text: 'ok' }] }]
  ] as const)('transmits chosen values through %s and omits provider defaults', async (transport, Connector, fields, result) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(result), { status: 200 }))
    const connector = new Connector(fetcher)
    await connector.ask(request, { connection: { ...connection, transport, model: 'chosen-model', reasoningEffort: 'high' }, apiKey: 'synthetic' })
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({ model: 'chosen-model', ...fields })
    fetcher.mockResolvedValue(new Response(JSON.stringify(result), { status: 200 }))
    await connector.ask(request, { connection: { ...connection, transport, reasoningEffort: 'default' }, apiKey: 'synthetic' })
    const body = JSON.parse(String(fetcher.mock.calls[1][1]?.body))
    for (const field of ['reasoning', 'reasoning_effort', 'output_config']) expect(body).not.toHaveProperty(field)
  })
})
