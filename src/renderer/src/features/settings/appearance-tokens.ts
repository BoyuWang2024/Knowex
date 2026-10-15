/** Maps validated preferences to renderer-only CSS tokens. Preview and App share
 * this implementation so saved choices and previews cannot diverge. */
import type { CSSProperties } from 'react'
import { normalizeAppearance, readingAppearance, type AppearanceFont, type AppearanceSettings } from '@shared/domain/appearance'

export const FONT_FAMILIES: Record<AppearanceFont, string> = {
  system: '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei", sans-serif',
  'noto-sans-sc': '"Knowex Noto Sans SC", "Microsoft YaHei", sans-serif',
  'noto-serif-sc': '"Knowex Noto Serif SC", "Songti SC", serif',
  inter: '"Knowex Inter", "Knowex Noto Sans SC", sans-serif'
}
export function appearanceTokens(input?: AppearanceSettings): CSSProperties & Record<string, string> {
  const value = normalizeAppearance(input)
  const reading = readingAppearance(value)
  const dark = value.theme === 'dark'
  return {
    colorScheme: dark ? 'dark' : 'light',
    '--ink': dark ? '#edf0fa' : '#152137',
    '--muted': dark ? '#a8b2c9' : '#617089',
    '--muted-strong': dark ? '#bec6d8' : '#465570',
    '--surface': dark ? '#191f30' : '#ffffff',
    '--surface-2': dark ? '#0c101c' : '#edf2fb',
    '--surface-3': dark ? '#242c41' : '#e8edf8',
    '--line': dark ? '#394158' : '#dce1ee',
    '--line-strong': dark ? '#59647c' : '#b9c3dc',
    '--glass': dark ? '#191f30df' : '#ffffffb8',
    '--accent-label': dark ? `color-mix(in srgb, ${value.accentColor} 45%, white)` : value.accentColor,
    // Status colors are separate from the configurable primary button fill;
    // dark surfaces need light labels and dark tinted backgrounds as a pair.
    '--success': dark ? '#8fd9b4' : '#246346',
    '--success-soft': dark ? '#19352b' : '#edf7f1',
    '--danger': dark ? '#ffaaa3' : '#a13f3a',
    '--danger-fill': dark ? '#992d39' : '#a13f3a',
    '--danger-soft': dark ? '#412629' : '#fff0ef',
    '--warning': dark ? '#f0cb8c' : '#8b5b22',
    '--warning-soft': dark ? '#392f20' : '#fff5e7',
    '--font-sans': FONT_FAMILIES[value.interfaceFont],
    '--font-serif': FONT_FAMILIES[value.interfaceFont],
    '--font-reading': FONT_FAMILIES[value.readingFont],
    '--green': value.accentColor,
    '--green-hover': `color-mix(in srgb, ${value.accentColor} 85%, black)`,
    '--green-soft': `color-mix(in srgb, ${value.accentColor} 12%, ${dark ? '#191f30' : 'white'})`,
    '--reading-color': reading.color,
    '--reading-background': reading.background
  }
}
