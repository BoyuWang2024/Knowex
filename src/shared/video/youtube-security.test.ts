/** Ensures future Video UI uses a fixed YouTube player origin policy instead of wildcard messaging. */
import { describe, expect, it } from 'vitest'
import { getYouTubePlayerTargetOrigin, isTrustedYouTubePlayerMessage, YOUTUBE_IFRAME_SANDBOX, YOUTUBE_PLAYER_ORIGINS } from './youtube-security'
import { isYouTubeEmbed, YOUTUBE_CLIENT_REFERER } from './youtube-client'

describe('YouTube player security', () => {
  it('identifies only exact embed requests with the packaged app id', () => {
    expect(YOUTUBE_CLIENT_REFERER).toBe('https://org.knowex.app/')
    expect(isYouTubeEmbed('https://www.youtube.com/embed/dQw4w9WgXcQ?enablejsapi=1')).toBe(true)
    for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com.evil.test/embed/dQw4w9WgXcQ', 'https://www.youtube.com:444/embed/dQw4w9WgXcQ']) expect(isYouTubeEmbed(url)).toBe(false)
  })
  it('uses exact player origins for postMessage target origins', () => {
    expect(getYouTubePlayerTargetOrigin('https://www.youtube.com/embed/dQw4w9WgXcQ?enablejsapi=1')).toBe('https://www.youtube.com')
    expect(getYouTubePlayerTargetOrigin('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1')).toBe('https://www.youtube-nocookie.com')
    expect(() => getYouTubePlayerTargetOrigin('https://www.youtube.com.evil.example/embed/dQw4w9WgXcQ')).toThrow('Unsupported')
    expect(Array.from(YOUTUBE_PLAYER_ORIGINS)).not.toContain('*')
  })

  it('checks both origin and message source window', () => {
    const source = {}
    expect(isTrustedYouTubePlayerMessage({ origin: 'https://www.youtube.com', source }, source)).toBe(true)
    expect(isTrustedYouTubePlayerMessage({ origin: 'https://www.youtube.com', source: {} }, source)).toBe(false)
    expect(isTrustedYouTubePlayerMessage({ origin: 'https://www.youtube.com.evil.example', source }, source)).toBe(false)
  })

  it('keeps the iframe sandbox narrow', () => {
    expect(YOUTUBE_IFRAME_SANDBOX).toContain('allow-scripts')
    expect(YOUTUBE_IFRAME_SANDBOX).toContain('allow-same-origin')
    expect(YOUTUBE_IFRAME_SANDBOX).not.toMatch(/allow-popups|allow-top-navigation|allow-forms/)
  })
})
