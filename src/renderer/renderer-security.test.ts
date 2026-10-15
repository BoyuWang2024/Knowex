/** CSP allows only the two player vendors and registered local media, not arbitrary frames/files. */
import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

describe('renderer Video embed policy', () => {
  it('allows only approved video player frames in CSP', async () => {
    const html = await readFile(new URL('./index.html', import.meta.url), 'utf8')
    const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)?.[1] ?? ''
    const directives = new Map(policy.split(';').map((directive) => {
      const [name, ...values] = directive.trim().split(/\s+/)
      return [name, values]
    }))

    expect(directives.get('frame-src')).toEqual(['https://www.youtube.com', 'https://www.youtube-nocookie.com', 'https://player.bilibili.com'])
    expect(directives.get('media-src')).toEqual(["'self'", 'knowex-media:'])
    expect(directives.get('script-src')?.join(' ')).not.toContain('youtube')
    expect(directives.get('connect-src')?.join(' ')).not.toContain('youtube')
  })
})
