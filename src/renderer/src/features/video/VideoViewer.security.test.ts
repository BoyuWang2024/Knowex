/** Video UI security guardrails; the iframe bridge must stay origin/source checked and use exact target origins. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(resolve('src/renderer/src/features/video/VideoViewer.tsx'), 'utf8')

describe('VideoViewer iframe message boundary', () => {
  it('posts YouTube player commands only to the resolved target origin', () => {
    expect(source).toContain('getYouTubePlayerTargetOrigin(embedUrl)')
    expect(source).toContain('postMessage(JSON.stringify(message), playerOrigin)')
    expect(source).not.toContain("postMessage(JSON.stringify(message), '*')")
    expect(source).not.toContain('postMessage(message, \'*\')')
  })

  it('requires trusted origin and source window before reading player messages', () => {
    expect(source).toContain('isTrustedYouTubePlayerMessage(event, iframe.current?.contentWindow)')
    expect(source).toContain("window.addEventListener('message', onMessage)")
    expect(source).toContain("window.removeEventListener('message', onMessage)")
    expect(source).toContain('YOUTUBE_IFRAME_SANDBOX')
    expect(source).toContain('YOUTUBE_IFRAME_ALLOW')
  })
})
