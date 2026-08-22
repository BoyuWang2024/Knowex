/** Transcript windowing keeps Video prompts small and deterministic around the active playback timestamp. */
import type { TranscriptSegment } from '../domain/models'

export interface TranscriptWindowOptions {
  beforeSeconds: number
  afterSeconds: number
}

export const DEFAULT_TRANSCRIPT_WINDOW: TranscriptWindowOptions = {
  beforeSeconds: 60,
  afterSeconds: 30
}

export function selectTranscriptWindow(
  segments: TranscriptSegment[],
  timestampSeconds: number,
  options: TranscriptWindowOptions = DEFAULT_TRANSCRIPT_WINDOW
): TranscriptSegment[] {
  const start = Math.max(0, timestampSeconds - Math.max(0, options.beforeSeconds))
  const end = timestampSeconds + Math.max(0, options.afterSeconds)
  return segments
    .filter((segment) => segment.endTimeSeconds >= start && segment.startTimeSeconds <= end)
    .sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)
}

export function formatTranscriptWindow(segments: TranscriptSegment[]): string {
  return segments.map((segment) => `${formatTimestamp(segment.startTimeSeconds)} ${segment.text}`).join('\n')
}

export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`
}
