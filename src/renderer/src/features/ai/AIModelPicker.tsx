/** Shared explicit model selector with a manual escape hatch. Catalog refreshes
 * never replace an existing selection or a partially typed model ID. */
import { useState } from 'react'
import type { AIModelPublic } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'

export function AIModelPicker({ value, models, onChange, disabled, defaultLabel }: {
  value: string; models: AIModelPublic[]; onChange(value: string): void; disabled?: boolean; defaultLabel?: string
}): React.JSX.Element {
  const { language } = useI18n(); const en = language === 'en-US'
  const [manual, setManual] = useState(false)
  const known = models.some(model => model.id === value)
  return <div className="ai-model-picker">
    <label className="field"><span>{en ? 'Model' : '模型'}</span>
      <select value={manual ? '__custom__' : value} disabled={disabled} onChange={event => {
        if (event.target.value === '__custom__') setManual(true)
        else { setManual(false); onChange(event.target.value) }
      }}>
        <option value="">{defaultLabel ?? (en ? 'Connection / CLI default' : '连接 / CLI 默认型号')}</option>
        {value && !known && <option value={value}>{value} · {en ? 'current' : '当前'}</option>}
        {models.map(model => <option key={model.id} value={model.id}>{model.displayName || model.id}{model.recommended ? (en ? ' · recommended' : ' · 推荐') : ''}</option>)}
        <option value="__custom__">{en ? 'Enter a custom model…' : '手动填写其他型号…'}</option>
      </select>
    </label>
    {manual && <label className="field"><span>{en ? 'Custom model ID' : '自定义模型 ID'}</span><input disabled={disabled} value={value} maxLength={160} onChange={event => onChange(event.target.value)} /></label>}
  </div>
}
