/** Shared task-level model controls. Parents own drafts and request snapshots;
 * this component never saves credentials, changes global defaults or sends AI. */
import { useId } from 'react'
import type { AIConnectionPublic, AIInferenceOptions, AIReasoningEffort, AITransport } from '@shared/domain/models'
import { reasoningEffortsFor } from '@shared/domain/ai-inference'
import { useI18n } from '../../i18n/I18nProvider'

interface Props {
  connections: AIConnectionPublic[]
  value: AIInferenceOptions
  onChange(value: AIInferenceOptions): void
  disabled?: boolean
  showConnection?: boolean
}

export function AIModelControls({ connections, value, onChange, disabled, showConnection = true }: Props): React.JSX.Element {
  const { language } = useI18n(); const en = language === 'en-US'
  const id = useId()
  const connection = value.connectionId !== undefined ? connections.find(item => item.id === value.connectionId) : connections.find(item => item.active) ?? connections[0]
  const model = value.model ?? connection?.model ?? ''
  return <fieldset className="ai-model-controls" disabled={disabled}>
    <legend>{en ? 'AI for this task' : '本次任务 AI'}</legend>
    {showConnection && <label className="field"><span>{en ? 'AI connection' : 'AI 连接'}</span>
      <select value={connection?.id ?? value.connectionId ?? ''} onChange={event => onChange({ connectionId: event.target.value })}>
        {!connection && <option value={value.connectionId ?? ''}>{en ? 'Choose a configured connection' : '请选择已配置连接'}</option>}
        {connections.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>}
    <div className="ai-model-fields">
      <label className="field"><span>{en ? 'Model' : '模型'}</span>
        <input value={model} disabled={!connection} maxLength={160} list={id} placeholder={en ? 'Connection / CLI default' : '连接 / CLI 默认型号'} onChange={event => onChange({ ...value, model: event.target.value })} />
        <datalist id={id}>{[...new Set(connections.filter(item => item.provider === connection?.provider).map(item => item.model).filter(Boolean))].map(item => <option key={item} value={item} />)}</datalist>
      </label>
      <AIReasoningSelect transport={connection?.transport} model={model} value={value.reasoningEffort ?? connection?.reasoningEffort ?? 'default'} disabled={!connection} onChange={reasoningEffort => onChange({ ...value, reasoningEffort })} />
    </div>
  </fieldset>
}

/** Also used beside the existing model editor, preserving its unsaved fields. */
export function AIReasoningSelect({ transport, model, value, onChange, disabled }: { transport?: AITransport; model?: string; value: AIReasoningEffort; onChange(value: AIReasoningEffort): void; disabled?: boolean }): React.JSX.Element {
  const { language } = useI18n(); const en = language === 'en-US'
  const values = reasoningEffortsFor(transport, model)
  const labels: Record<AIReasoningEffort, string> = en
    ? { default: 'Default', none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Maximum' }
    : { default: '默认', none: '无', minimal: '极低', low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高' }
  return <label className="field"><span>{en ? 'Reasoning effort' : '推理强度'}</span>
    <select value={value} disabled={disabled} onChange={event => onChange(event.target.value as AIReasoningEffort)}>
      {!values.includes(value) && <option value={value} disabled>{labels[value]} · {en ? 'unsupported' : '不支持'}</option>}
      {values.map(item => <option key={item} value={item}>{labels[item]}{item === 'default' ? '' : ` (${item})`}</option>)}
    </select>
  </label>
}
