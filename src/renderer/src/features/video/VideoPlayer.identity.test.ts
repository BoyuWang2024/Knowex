/** Exercise the actual adapter element returned by VideoPlayer without a DOM or
 * desktop window. React identity must change on explicit YouTube reopen, while
 * normal position/metadata updates and the other adapters retain identity. */
import { describe, expect, it } from 'vitest'
import type { VideoRecord } from '@shared/domain/video'
import { VideoPlayer } from './VideoPlayer'

const video: VideoRecord = {
  id: 'video-GTXTQ_sOxak', platform: 'youtube', videoId: 'GTXTQ_sOxak',
  sourceUrl: 'https://www.youtube.com/watch?v=GTXTQ_sOxak',
  canonicalUrl: 'https://www.youtube.com/watch?v=GTXTQ_sOxak',
  lastPositionSeconds: 37,
  createdAt: '2026-10-18T00:00:00.000Z', openedAt: '2026-10-18T00:00:00.000Z'
}
const element = (record: VideoRecord, playbackSessionId = 1) => VideoPlayer({
  playbackSessionId,
  video: record, initialSeconds: record.lastPositionSeconds, capturing: false,
  onReady: () => {}, onTimestamp: () => {}
})

describe('VideoPlayer adapter identity', () => {
  it('replaces a stalled YouTube adapter when the same video is explicitly reopened', () => {
    const before = element(video)
    const reopened = element(video, 2)
    expect(reopened.type).toBe(before.type)
    expect(reopened.key).not.toBe(before.key)
    expect(reopened.props).toMatchObject({ initialSeconds: 37 })
  })

  it('keeps the same YouTube adapter when saving position, title or ROI', () => {
    const updated = { ...video, title: 'Updated title', openedAt: '2026-10-18T00:01:00.000Z', lastPositionSeconds: 80, roi: { x: 0, y: 0, width: .5, height: .5 } }
    expect(element(updated).key).toBe(element(video).key)
  })

  it.each(['local', 'bilibili'] as const)('does not change %s adapter identity on reopen', platform => {
    const original = { ...video, platform }
    const before = element(original)
    const after = element({ ...original, openedAt: '2026-10-18T00:01:00.000Z' }, 2)
    expect(after.type).toBe(before.type)
    expect(after.key).toBe(before.key)
  })
})
