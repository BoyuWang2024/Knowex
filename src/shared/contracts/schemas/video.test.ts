/** Covers malformed Video IPC inputs before they can reach main-process capture or AI services. */
import { describe, expect, it } from 'vitest'
import { askVideoInputSchema, captureVideoFrameInputSchema, completeVideoAgentAskInputSchema, importTranscriptInputSchema, openVideoInputSchema } from './video'

describe('video IPC schemas', () => {
  it('bounds open and capture inputs', () => {
    expect(openVideoInputSchema.parse({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }).url).toContain('youtube')
    expect(() => openVideoInputSchema.parse({ url: '' })).toThrow()
    expect(() => captureVideoFrameInputSchema.parse({ videoId: 'dQw4w9WgXcQ', bounds: { x: 0, y: 0, width: 10, height: 20 } })).toThrow()
  })

  it('rejects oversized transcript and malformed image inputs', () => {
    expect(() => importTranscriptInputSchema.parse({ videoId: 'dQw4w9WgXcQ', segments: [{ startTimeSeconds: 1, endTimeSeconds: 2, text: '' }] })).toThrow()
    expect(() => askVideoInputSchema.parse({
      videoId: 'dQw4w9WgXcQ',
      question: 'Q',
      timestampSeconds: 1,
      includeImage: true,
      imageDataUrl: 'data:image/jpeg;base64,AAAA',
      history: []
    })).toThrow()
  })

  it('validates Video agent completion as request id plus answer only', () => {
    const parsed = completeVideoAgentAskInputSchema.parse({
      requestId: '00000000-0000-4000-8000-000000000000',
      answer: 'A',
      videoId: 'dQw4w9WgXcQ',
      path: 'C:\\Users\\someone\\secret.md',
      executable: 'codex.exe'
    })

    expect(parsed).toEqual({
      requestId: '00000000-0000-4000-8000-000000000000',
      answer: 'A'
    })
    expect(() => completeVideoAgentAskInputSchema.parse({ requestId: 'not-a-uuid', answer: 'A' })).toThrow()
  })
})
