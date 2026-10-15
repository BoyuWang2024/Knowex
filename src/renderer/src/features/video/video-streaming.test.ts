/** Tests video evidence snapshots and durable failure states used by the chat and IPC. */
import { describe, expect, it } from 'vitest'
import type { CapturedFrame, ChatMessage, TranscriptSegment } from '@shared/domain/models'
import { buildVideoAskSnapshot, cancelledVideoConversation, completedVideoConversation, failedVideoConversation } from './video-streaming'

describe('video streaming helpers', () => {
  it('builds the same bounded Video Ask snapshot used by legacy and streaming paths', () => {
    const history = [message('m1', 'user', 'Earlier question'), message('m2', 'assistant', 'Earlier answer')]
    const transcript: TranscriptSegment[] = [
      { videoId: 'dQw4w9WgXcQ', startTimeSeconds: 7, endTimeSeconds: 8, text: 'First line.' },
      { videoId: 'dQw4w9WgXcQ', startTimeSeconds: 9, endTimeSeconds: 10, text: 'Second line.' }
    ]
    const frame: CapturedFrame = {
      id: 'frame-1',
      timestampSeconds: 9,
      roi: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
      width: 640,
      height: 360,
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,AAAA',
      source: 'video-frame',
      lifecycle: 'ready',
      capturedAt: '2026-01-01T00:00:00.000Z'
    }

    expect(buildVideoAskSnapshot({
      videoId: 'dQw4w9WgXcQ',
      question: 'Explain this moment.',
      timestampSeconds: 45,
      transcript,
      roi: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
      capturedFrame: frame,
      includeImage: true,
      history
    })).toEqual({
      videoId: 'dQw4w9WgXcQ',
      question: 'Explain this moment.',
      timestampSeconds: 9,
      transcriptText: '0:07 First line.\n0:09 Second line.',
      includeImage: true,
      imageDataUrl: 'data:image/png;base64,AAAA',
      roi: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
      history: [
        { role: 'user', content: 'Earlier question' },
        { role: 'assistant', content: 'Earlier answer' }
      ]
    })
  })

  it('does not silently include missing capture data when image inclusion is requested', () => {
    expect(buildVideoAskSnapshot({
      videoId: 'dQw4w9WgXcQ',
      question: 'Q',
      timestampSeconds: 1,
      transcript: [],
      includeImage: true,
      history: []
    })).toMatchObject({ includeImage: true, imageDataUrl: undefined })
  })

  it('filters local-only failure messages out of the next Video prompt history', () => {
    expect(buildVideoAskSnapshot({
      videoId: 'dQw4w9WgXcQ',
      question: 'Try again',
      timestampSeconds: 1,
      transcript: [],
      includeImage: false,
      history: [
        message('u1', 'user', 'Previous question'),
        { ...message('a1', 'assistant', 'Provider failed'), localOnly: true },
        message('u2', 'user', 'Useful follow-up')
      ]
    }).history).toEqual([
      { role: 'user', content: 'Previous question' },
      { role: 'user', content: 'Useful follow-up' }
    ])
  })

  it('keeps only one final assistant message on completed output', () => {
    const user = message('u1', 'user', 'Q')
    const assistant = message('a1', 'assistant', '')

    expect(completedVideoConversation([], user, assistant, 'Final')).toEqual([
      user,
      { ...assistant, content: 'Final' }
    ])
  })

  it('does not promote cancelled partial text into canonical assistant history', () => {
    const previous = [message('old', 'assistant', 'Earlier')]
    const user = message('u1', 'user', 'Q')

    expect(cancelledVideoConversation(previous, user)).toEqual([...previous, user])
  })

  it('records failures as error messages rather than successful assistant answers', () => {
    const user = message('u1', 'user', 'Q')
    const assistant = message('a1', 'assistant', '')

    expect(failedVideoConversation([], user, assistant, new Error('failed'), 'fallback')).toEqual([
      user,
      { ...assistant, content: 'failed', status: 'failed', localOnly: true }
    ])
  })
})

function message(id: string, role: ChatMessage['role'], content: string): ChatMessage {
  return { id, role, content, createdAt: '2026-01-01T00:00:00.000Z' }
}
