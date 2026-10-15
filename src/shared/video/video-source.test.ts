/** Source identity/security regressions; legacy YouTube notes must keep their ids. */
import { describe, expect, it } from 'vitest'
import { normalizeVideoUrl, videoTimestampUrl } from './video-source'
import { videoIdSchema } from '../contracts/schemas/video'

describe('video sources', () => {
  it('preserves legacy YouTube identity and explicitly supplied zero timestamps', () => {
    expect(normalizeVideoUrl('https://youtu.be/dQw4w9WgXcQ?t=0')).toMatchObject({ platform: 'youtube', videoId: 'dQw4w9WgXcQ', startTimeSeconds: 0, hasStartTime: true })
    expect(normalizeVideoUrl('dQw4w9WgXcQ')).toMatchObject({ hasStartTime: false })
  })
  it('normalizes Bilibili BV/av links and keeps parts distinct', () => {
    const a = normalizeVideoUrl('https://www.bilibili.com/video/BV1wP4m1x7DQ/?p=2&t=42&tracking=discard')!
    expect(a).toMatchObject({ platform: 'bilibili', videoId: 'bili-BV1wP4m1x7DQ-p2', startTimeSeconds: 42 })
    expect(a.canonicalUrl).toBe('https://www.bilibili.com/video/BV1wP4m1x7DQ?p=2')
    expect(new URL(a.embedUrl).searchParams.get('danmaku')).toBe('0')
    expect(new URL(a.embedUrl).searchParams.get('t')).toBe('42')
    expect(normalizeVideoUrl('https://bilibili.com/video/av170001')).toMatchObject({ videoId: 'bili-av170001-p1' })
    expect(normalizeVideoUrl('https://bilibili.com/video/BV1wP4m1x7DQ')?.videoId).not.toBe(a.videoId)
  })
  it('rejects untrusted hosts, ports, credentials and malformed parts/ids', () => {
    for (const value of ['http://bilibili.com/video/BV1wP4m1x7DQ', 'https://bilibili.com.evil.test/video/BV1wP4m1x7DQ', 'https://x@bilibili.com/video/BV1wP4m1x7DQ', 'https://www.youtube.com:444/watch?v=dQw4w9WgXcQ', 'https://bilibili.com/video/BV1wP4m1x7DQ?p=NaN', 'https://bilibili.com/video/../secret', 'file:///C:/secret.mp4']) expect(normalizeVideoUrl(value)).toBeNull()
    for (const value of ['../../secret', 'folder\\thing', '%2e%2e/secret']) expect(videoIdSchema.safeParse(value).success).toBe(false)
    expect(videoIdSchema.parse('local-' + 'a'.repeat(32))).toHaveLength(38)
  })
  it('formats time links correctly for all platforms', () => {
    expect(videoTimestampUrl({ platform: 'bilibili', canonicalUrl: 'https://www.bilibili.com/video/av170001?p=2' }, 6.5)).toContain('p=2&t=6')
    expect(videoTimestampUrl({ platform: 'local', canonicalUrl: 'knowex-media://video/local-abc' }, 6)).toBe('knowex-media://video/local-abc#t=6')
  })
})
