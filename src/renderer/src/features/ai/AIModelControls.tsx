/** Shared task-level model controls. Parents own drafts and request snapshots;
 * this component never saves credentials, changes global defaults or sends AI. */
import { AIModelPicker } from './AIModelPicker'
import { useAIModels } from './useAIModels'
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
  const connection = value.connectionId !== undefined ? connections.find(item => item.id === value.connectionId) : connections.find(item => item.active) ?? connections[0]
  const model = value.model ?? connection?.model ?? ''
  const catalog = useAIModels(connection)
  const models = catalog.models.length ? catalog.models : [...new Set(connections.filter(item => item.provider === connection?.provider).map(item => item.model).filter((item): item is string => Boolean(item)))].map(id => ({ id, provider: connection!.provider, transport: connection!.transport, recommended: false }))
  return <fieldset className="ai-model-controls" disabled={disabled}>
    <legend>{en ? 'AI for this task' : '本次任务 AI'}</legend>
    {showConnection && <label className="field"><span>{en ? 'AI connection' : 'AI 连接'}</span>
      <select value={connection?.id ?? value.connectionId ?? ''} onChange={event => onChange({ connectionId: event.target.value })}>
        {!connection && <option value={value.connectionId ?? ''}>{en ? 'Choose a configured connection' : '请选择已配置连接'}</option>}
        {connections.map(item => <option key={item.id} value={item.id}>{item.name} · {item.transport.endsWith('-cli') ? 'CLI' : 'API'}</option>)}
      </select>
    </label>}
    <div className="ai-model-fields">
      <AIModelPicker value={model} models={models} disabled={!connection} onChange={model => onChange({ ...value, model, reasoningEffort: 'default' })} />
      <AIReasoningSelect transport={connection?.transport} model={model} available={catalog.models.find(item => item.id === model)?.reasoningEfforts} value={value.reasoningEffort ?? connection?.reasoningEffort ?? 'default'} disabled={!connection} onChange={reasoningEffort => onChange({ ...value, reasoningEffort })} />
    </div>
    <button type="button" className="button" disabled={!connection || catalog.loading} onClick={catalog.refresh}>{catalog.loading ? (en ? 'Loading models…' : '正在读取模型…') : (en ? 'Refresh available models' : '刷新可选模型')}</button>
    {catalog.error && <small role="status">{catalog.error}</small>}
  </fieldset>
}

/** Also used beside the existing model editor, preserving its unsaved fields. */
export function AIReasoningSelect({ transport, model, value, onChange, disabled, available }: { transport?: AITransport; model?: string; value: AIReasoningEffort; onChange(value: AIReasoningEffort): void; disabled?: boolean; available?: readonly AIReasoningEffort[] }): React.JSX.Element {
  const { language } = useI18n(); const en = language === 'en-US'
  const values = available ?? reasoningEffortsFor(transport, model)
  const labels: Record<AIReasoningEffort, string> = en
    ? { default: 'Default', none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Maximum', ultra: 'Ultra' }
    : { default: '默认', none: '无', minimal: '极低', low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高', ultra: '超高' }
  return <label className="field"><span>{en ? 'Reasoning effort' : '推理强度'}</span>
    <select value={value} disabled={disabled} onChange={event => onChange(event.target.value as AIReasoningEffort)}>
      {!values.includes(value) && <option value={value} disabled>{labels[value]} · {en ? 'unsupported' : '不支持'}</option>}
      {values.map(item => <option key={item} value={item}>{labels[item]}{item === 'default' ? '' : ` (${item})`}</option>)}
    </select>
  </label>
}
