import { describe, expect, it } from 'vitest'
import { serializeCliPrompt } from './cli-prompt-serializer'

describe('CLI prompt serializer', () => {
  it('serializes history and current question exactly once in stable section order', () => {
    const prompt = serializeCliPrompt({
      systemPrompt: 'system',
      evidenceText: 'evidence only',
      messages: [
        { role: 'user', content: 'old question' },
        { role: 'assistant', content: 'old answer' },
        { role: 'user', content: 'current question' }
      ],
      images: []
    })

    expect(prompt.indexOf('KNOWEX_SYSTEM_INSTRUCTION')).toBeLessThan(prompt.indexOf('KNOWEX_ANNOTATION_EVIDENCE'))
    expect(prompt.indexOf('KNOWEX_ANNOTATION_EVIDENCE')).toBeLessThan(prompt.indexOf('KNOWEX_CHAT_HISTORY'))
    expect(prompt.indexOf('KNOWEX_MEMORY_CONTEXT')).toBeLessThan(prompt.indexOf('KNOWEX_CHAT_HISTORY'))
    expect(prompt.indexOf('KNOWEX_CHAT_HISTORY')).toBeLessThan(prompt.indexOf('KNOWEX_CURRENT_USER_QUESTION'))
    expect(prompt.match(/old question/g)).toHaveLength(1)
    expect(prompt.match(/current question/g)).toHaveLength(1)
    expect(prompt).toContain('evidence only')
  })

  it('serializes Memory in its own bounded section for local CLI providers', () => {
    const prompt = serializeCliPrompt({
      systemPrompt: 'system',
      evidenceText: 'evidence says B',
      memoryText: '[M1] stale memory says A',
      messages: [{ role: 'user', content: 'answer from evidence' }],
      images: []
    })

    expect(prompt).toContain('<<<KNOWEX_MEMORY_CONTEXT>>>')
    expect(prompt).toContain('[M1] stale memory says A')
    expect(prompt.indexOf('evidence says B')).toBeLessThan(prompt.indexOf('[M1] stale memory says A'))
  })
})
