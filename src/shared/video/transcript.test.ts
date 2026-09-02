/** Verifies deterministic transcript context selection around Video Ask timestamps. */
import { describe, expect, it } from 'vitest'
import type { TranscriptSegment } from '../domain/models'
import { formatTranscriptWindow, selectTranscriptWindow } from './transcript'

const segments: TranscriptSegment[] = [
  { videoId: 'v', startTimeSeconds: 0, endTimeSeconds: 8, text: 'intro' },
  { videoId: 'v', startTimeSeconds: 50, endTimeSeconds: 70, text: 'near before' },
  { videoId: 'v', startTimeSeconds: 90, endTimeSeconds: 95, text: 'near after' },
  { videoId: 'v', startTimeSeconds: 200, endTimeSeconds: 210, text: 'far' }
]

describe('transcript window', () => {
  it('selects segments around a timestamp', () => {
    expect(selectTranscriptWindow(segments, 80, { beforeSeconds: 30, afterSeconds: 20 }).map((item) => item.text)).toEqual(['near before', 'near after'])
  })

  it('formats timestamps for context previews', () => {
    expect(formatTranscriptWindow(selectTranscriptWindow(segments, 80, { beforeSeconds: 30, afterSeconds: 20 }))).toBe('0:50 near before\n1:30 near after')
  })
})
