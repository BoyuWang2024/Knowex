/** Locks YouTube normalization to supported HTTPS URL shapes and stable canonical video identity. */
import { describe, expect, it } from 'vitest'
import { normalizeYouTubeUrl } from './youtube-url'

describe('normalizeYouTubeUrl', () => {
  it('normalizes watch URLs with playlist and timestamp', () => {
    const result = normalizeYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&index=4&t=1h2m3s')
    expect(result).toMatchObject({
      platform: 'youtube',
      videoId: 'dQw4w9WgXcQ',
      playlistId: 'PL123',
      playlistIndex: 4,
      startTimeSeconds: 3723,
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&index=4'
    })
    expect(result?.embedUrl).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=0&rel=0&modestbranding=1&enablejsapi=1&playsinline=1&start=3723&list=PL123&index=4')
  })

  it('normalizes youtu.be and embed URLs', () => {
    expect(normalizeYouTubeUrl('https://youtu.be/dQw4w9WgXcQ?t=42')?.startTimeSeconds).toBe(42)
    expect(normalizeYouTubeUrl('https://www.youtube.com/embed/dQw4w9WgXcQ?start=7')?.embedUrl).toContain('/embed/dQw4w9WgXcQ?')
  })

  it('extracts stable video identity from supported YouTube shapes with noisy query params', () => {
    expect(normalizeYouTubeUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ?si=abc&utm_source=test')?.videoId).toBe('dQw4w9WgXcQ')
    expect(normalizeYouTubeUrl('https://m.youtube.com/live/dQw4w9WgXcQ?feature=share')?.canonicalUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    expect(normalizeYouTubeUrl('https://music.youtube.com/watch?v=dQw4w9WgXcQ&feature=share')?.videoId).toBe('dQw4w9WgXcQ')
    expect(normalizeYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&time_continue=73')?.startTimeSeconds).toBe(73)
  })

  it('accepts a bare video id', () => {
    expect(normalizeYouTubeUrl('dQw4w9WgXcQ')?.canonicalUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  })

  it('rejects invalid, unsupported, and non-HTTPS URLs', () => {
    expect(normalizeYouTubeUrl('https://vimeo.com/123')).toBeNull()
    expect(normalizeYouTubeUrl('https://www.youtube.com/watch?v=nope')).toBeNull()
    expect(normalizeYouTubeUrl('not a url')).toBeNull()
    expect(normalizeYouTubeUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeYouTubeUrl('file:///C:/temp/video.html')).toBeNull()
    expect(normalizeYouTubeUrl('data:text/html;base64,PGgxPk5vPC9oMT4=')).toBeNull()
    expect(normalizeYouTubeUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(normalizeYouTubeUrl('https://www.youtube.com.evil.example/watch?v=dQw4w9WgXcQ')).toBeNull()
  })
})
