/** Accessible custom frame controls; native sizing remains owned by Electron. */
import { Minus, Square, X } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
export function WindowControls({ onError }: { onError(error: unknown): void }): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  return <div className="window-controls">{([
    ['minimize', en ? 'Minimize' : '最小化', Minus],
    ['maximize', en ? 'Maximize / restore' : '最大化 / 还原', Square],
    ['close', en ? 'Close window' : '关闭窗口', X]
  ] as const).map(([command, label, Icon]) => <button type="button" key={command} className={command} aria-label={label} title={label} onClick={() => { void window.knowex.window.control(command).catch(onError) }}><Icon size={16} /></button>)}</div>
}
