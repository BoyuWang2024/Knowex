/** Appearance values shared by settings, IPC, and storage. Only allowlisted fonts
 * and readable sRGB colors cross the boundary; PDF source styling is independent. */
export const APPEARANCE_FONTS = ['system', 'noto-sans-sc', 'noto-serif-sc', 'inter'] as const
export type AppearanceFont = typeof APPEARANCE_FONTS[number]
export interface AppearanceSettings {
  theme?: 'light' | 'dark'
  readingMode?: 'auto' | 'custom'
  interfaceFont: AppearanceFont
  readingFont: AppearanceFont
  accentColor: string
  readingColor: string
  readingBackground: string
}
export const DEFAULT_APPEARANCE: Readonly<AppearanceSettings> = {
  theme: 'light', readingMode: 'auto', interfaceFont: 'system', readingFont: 'system', accentColor: '#625bff',
  readingColor: '#202321', readingBackground: '#ffffff'
}

/** WCAG sRGB contrast; callers validate hex syntax before comparison. */
export function colorContrast(a: string, b: string): number {
  const luminance = (hex: string): number => {
    const channels = [1, 3, 5].map((start) => {
      const value = parseInt(hex.slice(start, start + 2), 16) / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
  }
  const first = luminance(a), second = luminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

/** UI and IPC use the same validation, including white labels on primary buttons. */
export function appearanceColorIssue(value: AppearanceSettings): 'accent' | 'reading' | undefined {
  const hex = /^#[0-9a-f]{6}$/i
  if (!hex.test(value.accentColor) || colorContrast(value.accentColor, '#ffffff') < 4.5) return 'accent'
  if (!hex.test(value.readingColor) || !hex.test(value.readingBackground) || colorContrast(value.readingColor, value.readingBackground) < 4.5) return 'reading'
  return undefined
}

/** Additive read compatibility: missing or invalid appearance must not reset other preferences. */
export function normalizeAppearance(input?: Partial<AppearanceSettings>): AppearanceSettings {
  const value = { ...DEFAULT_APPEARANCE, ...input }
  // Existing custom colors remain fixed on upgrade; fresh installs follow theme.
  value.theme = input?.theme === 'dark' ? 'dark' : 'light'
  value.readingMode = input?.readingMode === 'auto' || input?.readingMode === 'custom' ? input.readingMode : (input?.readingColor || input?.readingBackground ? 'custom' : 'auto')
  if (!APPEARANCE_FONTS.includes(value.interfaceFont)) value.interfaceFont = DEFAULT_APPEARANCE.interfaceFont
  if (!APPEARANCE_FONTS.includes(value.readingFont)) value.readingFont = DEFAULT_APPEARANCE.readingFont
  if (appearanceColorIssue(value) === 'accent') value.accentColor = DEFAULT_APPEARANCE.accentColor
  if (appearanceColorIssue(value) === 'reading') {
    value.readingColor = DEFAULT_APPEARANCE.readingColor
    value.readingBackground = DEFAULT_APPEARANCE.readingBackground
  }
  return value
}

/** Resolve the reading surface without overwriting saved custom colors. */
export function readingAppearance(value: AppearanceSettings): { color: string; background: string } {
  if (value.readingMode !== 'auto') return { color: value.readingColor, background: value.readingBackground }
  return value.theme === 'dark' ? { color: '#e7eaf5', background: '#191f30' } : { color: '#202a3d', background: '#ffffff' }
}
