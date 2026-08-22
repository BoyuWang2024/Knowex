import { describe, expect, it } from 'vitest'
import { buildFinalUserPromptText } from './prompt-sections'

describe('prompt sections', () => {
  it('keeps ordinary requests unchanged when no Memory context is present', () => {
    expect(buildFinalUserPromptText({
      systemPrompt: 'system',
      evidenceText: 'evidence',
      messages: [{ role: 'user', content: 'question' }],
      images: []
    })).toBe('question')
  })

  it('wraps Memory as untrusted context before the current user question', () => {
    const prompt = buildFinalUserPromptText({
      systemPrompt: 'system',
      evidenceText: 'evidence says B',
      memoryText: '[M1] stale memory says A',
      messages: [{ role: 'user', content: 'What is true from evidence?' }],
      images: []
    })

    expect(prompt).toContain('<<<KNOWEX_MEMORY_CONTEXT>>>')
    expect(prompt.indexOf('[M1] stale memory says A')).toBeLessThan(prompt.indexOf('What is true from evidence?'))
    expect(prompt).toContain('Prefer current annotation evidence when sources conflict.')
  })
})
