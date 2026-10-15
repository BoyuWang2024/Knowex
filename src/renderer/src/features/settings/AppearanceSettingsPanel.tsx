/** Controlled appearance controls embedded in the Appearance pane. The parent owns
 * drafts/save receipts; preview is local and never mutates persisted settings. */
import { APPEARANCE_FONTS, appearanceColorIssue, readingAppearance, DEFAULT_APPEARANCE, type AppearanceSettings } from '@shared/domain/appearance'
import type { AppLanguage } from '@shared/domain/models'
import { appearanceTokens, FONT_FAMILIES } from './appearance-tokens'
import { useId } from 'react'

export function AppearanceSettingsPanel({ value, onChange, language, updatedAt }: {
  value: AppearanceSettings; onChange(value: AppearanceSettings): void; language: AppLanguage; updatedAt?: string
}): React.JSX.Element {
  const en = language === 'en-US'
  const labelId = useId()
  const labels = {
    system: en ? 'System font' : '系统字体',
    'noto-sans-sc': en ? 'Noto Sans SC · Sans serif' : 'Noto Sans SC · 黑体',
    'noto-serif-sc': en ? 'Noto Serif SC · Serif' : 'Noto Serif SC · 宋体',
    inter: en ? 'Inter · Noto Sans SC fallback' : 'Inter · 中文使用 Noto Sans SC'
  }
  const reading = readingAppearance(value)
  const issue = appearanceColorIssue(value)
  return <section className="settings-card appearance-settings" aria-labelledby="appearance-title">
    <div className="settings-card-heading"><h3 id="appearance-title">{en ? 'Fonts & colors' : '字体与颜色'}</h3></div>
    <label className="field"><span>{en ? 'Theme' : '界面主题'}</span><select aria-label={en ? 'Theme' : '界面主题'} value={value.theme ?? 'light'} onChange={(event) => onChange({ ...value, theme: event.target.value as 'light' | 'dark' })}><option value="light">{en ? 'Light' : '浅色'}</option><option value="dark">{en ? 'Dark' : '深色'}</option></select></label>
    <label className="field"><span>{en ? 'Reading colors' : '正文配色方式'}</span><select aria-label={en ? 'Reading colors' : '正文配色方式'} value={value.readingMode ?? 'custom'} onChange={(event) => onChange({ ...value, readingMode: event.target.value as 'auto' | 'custom' })}><option value="auto">{en ? 'Follow theme' : '跟随主题'}</option><option value="custom">{en ? 'Custom colors' : '自定义颜色'}</option></select></label>
    {(['interfaceFont' , 'readingFont'] as const).map((key) => <label className="field" key={key}>
      <span id={`${labelId}-${key}`}>{key === 'interfaceFont' ? (en ? 'Interface font' : '界面字体') : (en ? 'Notes & AI font' : '笔记与 AI 正文字体')}</span>
      <select aria-labelledby={`${labelId}-${key}`} value={value[key]} onChange={(event) => onChange({ ...value, [key]: event.target.value as AppearanceSettings[typeof key] })}>
        {APPEARANCE_FONTS.map((font) => <option key={font} value={font}>{labels[font]}</option>)}
      </select>
    </label>)}
    <div className="appearance-colors">{(['accentColor', 'readingColor', 'readingBackground'] as const).map((key) => <label className="field" key={key}>
      <span id={`${labelId}-${key}`}>{key === 'accentColor' ? (en ? 'Accent color' : '界面主色') : key === 'readingColor' ? (en ? 'Reading text' : '正文文字') : (en ? 'Reading background' : '正文背景')}</span>
      <input type="color" disabled={key !== 'accentColor' && value.readingMode === 'auto'} aria-labelledby={`${labelId}-${key}`} value={value[key]} aria-describedby="appearance-contrast" onChange={(event) => onChange({ ...value, [key]: event.target.value })} />
      <span className="appearance-hex">{value[key].toUpperCase()}</span>
    </label>)}</div>
    <div className="appearance-presets" aria-label={en ? 'Color presets' : '配色预设'}>
      {[
        [en ? 'Forest' : '森林', '#2f684f', '#202321', '#ffffff'],
        [en ? 'Ocean' : '海蓝', '#245c91', '#253444', '#f4f8fc'],
        [en ? 'Paper' : '暖纸', '#79512c', '#403426', '#faf3e4'],
        [en ? 'Violet' : '紫藤', '#67458c', '#33283e', '#faf6ff']
      ].map(([name, accentColor, readingColor, readingBackground]) => <button type="button" className="button" key={name} onClick={() => onChange({ ...value, accentColor, readingColor, readingBackground, readingMode: 'custom' })}>{name}</button>)}
    </div>
    <p id="appearance-contrast" className={issue ? 'inline-error' : 'appearance-description'} role={issue ? 'alert' : undefined}>
      {issue === 'accent' ? (en ? 'Choose a darker accent so white button labels remain readable (4.5:1).' : '请选择更深的主色，保证白色按钮文字清晰（对比度至少 4.5:1）。') : issue === 'reading' ? (en ? 'Increase text/background contrast to at least 4.5:1.' : '请增大正文与背景的明暗差异，对比度至少达到 4.5:1。') : (en ? 'Text contrast meets 4.5:1.' : '文字对比度已达到 4.5:1。')}
    </p>
    <div className="appearance-preview" style={{ ...appearanceTokens(value), color: 'var(--ink)', background: 'var(--surface)', fontFamily: FONT_FAMILIES[value.interfaceFont] }}>
      <strong>{en ? 'Interface preview' : '界面预览'}</strong><span className="appearance-preview-action">{en ? 'Primary action' : '主要操作'}</span>
      <p style={{ fontFamily: FONT_FAMILIES[value.readingFont], color: reading.color, background: reading.background }}>{en ? 'Research starts with careful reading. ' : '研究始于认真阅读，理解来自持续思考。'}Knowex · Attention 123</p>
    </div>
    <div className="appearance-footer"><button type="button" className="button" onClick={() => onChange({ ...DEFAULT_APPEARANCE })}>{en ? 'Reset appearance draft' : '重置外观草稿'}</button>
      <span>{updatedAt ? `${en ? 'Last saved' : '上次保存'} · ${new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(updatedAt))}` : (en ? 'Not saved yet' : '尚未保存外观设置')}</span></div>
    <details><summary>{en ? 'Offline font installation & licenses' : '离线字体安装与许可证'}</summary>
      <p className="appearance-description">{en ? 'No system installation is required. To use these fonts in other apps, open resources/app.asar.unpacked/out/renderer/fonts inside the Knowex installation folder, then double-click a TTF file and choose Install. Each font includes its OFL license.' : 'Knowex 内使用无需安装。如需用于其他软件，在 Knowex 安装目录打开 resources/app.asar.unpacked/out/renderer/fonts，双击 TTF 文件并选择“安装”。每款字体均附带 OFL 许可证。'}</p>
    </details>
  </section>
}
