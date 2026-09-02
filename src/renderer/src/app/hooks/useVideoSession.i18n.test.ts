/** Stage 6 i18n guardrails for Video session notices; user-visible workflow messages should use the shared dictionary. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const hookSource = readFileSync(resolve('src/renderer/src/app/hooks/useVideoSession.ts'), 'utf8')
const translationsSource = readFileSync(resolve('src/renderer/src/i18n/translations.ts'), 'utf8')

describe('useVideoSession i18n integration', () => {
  it('uses global translation keys for Video workflow notices and errors', () => {
    expect(hookSource).toContain("t('notice.videoOpened'")
    expect(hookSource).toContain("t('notice.videoFrameCaptured'")
    expect(hookSource).toContain("t('notice.videoOpenBeforeAsk')")
    expect(hookSource).not.toContain('Video opened at ${')
    expect(hookSource).not.toContain('Captured ${frame.width}')
    expect(hookSource).not.toContain('Open a video before asking.')
  })

  it('defines Video notice keys in both supported dictionaries', () => {
    const keys = ['notice.videoOpened', 'notice.videoFrameCaptured', 'notice.videoOpenBeforeAsk']
    for (const key of keys) {
      expect(translationsSource.match(new RegExp(`'${key}'`, 'g'))).toHaveLength(2)
    }
  })
})
