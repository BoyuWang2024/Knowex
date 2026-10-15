/** Appearance safety and legacy-input tests: UI and IPC must reject unreadable
 * combinations without silently changing source-document or unrelated settings. */
import { describe, expect, it } from 'vitest'
import { appearanceColorIssue, colorContrast, DEFAULT_APPEARANCE, normalizeAppearance, readingAppearance } from './appearance'
import { appearanceSettingsSchema, saveAppSettingsInputSchema } from '../contracts/schemas/settings'

describe('appearance boundary', () => {
  it('accepts readable presets and rejects low-contrast custom colors', () => {
    expect(colorContrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(appearanceColorIssue({ ...DEFAULT_APPEARANCE })).toBeUndefined()
    expect(appearanceSettingsSchema.safeParse({ ...DEFAULT_APPEARANCE, accentColor: '#eeeeee' }).success).toBe(false)
    expect(appearanceSettingsSchema.safeParse({ ...DEFAULT_APPEARANCE, readingColor: '#ffffff' }).success).toBe(false)
    expect(appearanceSettingsSchema.safeParse({ ...DEFAULT_APPEARANCE, readingColor: 'url(https://example.com)' }).success).toBe(false)
    expect(appearanceSettingsSchema.safeParse({ ...DEFAULT_APPEARANCE, interfaceFont: 'arbitrary' }).success).toBe(false)
  })
  it('preserves valid fields when older or damaged appearance values are read', () => {
    expect(normalizeAppearance()).toEqual(DEFAULT_APPEARANCE)
    expect(normalizeAppearance({ readingFont: 'noto-serif-sc', accentColor: '#ffffff' })).toEqual({ ...DEFAULT_APPEARANCE, readingFont: 'noto-serif-sc' })
    expect(saveAppSettingsInputSchema.safeParse({ captureShortcut: 'Alt+K', cleanupTempOnExit: false, zoteroAutoSync: false, confirmAnnotationDelete: true }).success).toBe(true)
  })
})

describe('theme migration', () => {
  it('preserves old explicit reading colors and uses automatic colors only when selected', () => {
    const old = normalizeAppearance({ readingColor: '#202321', readingBackground: '#ffffff' })
    expect(old.readingMode).toBe('custom')
    expect(readingAppearance({ ...old, theme: 'dark' }).background).toBe('#ffffff')
    expect(readingAppearance({ ...old, theme: 'dark', readingMode: 'auto' }).background).toBe('#191f30')
  })
})
