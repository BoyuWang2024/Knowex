/** Owns the current app notice and its dismissal timer. Repeated identical
 * messages get a fresh lifetime; old timers cannot clear a newer notice. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { toUserMessage } from '../errors'

export interface AppNotice {
  kind: 'error' | 'success'
  text: string
}

export function useNotice(): {
  notice?: AppNotice
  flash(kind: AppNotice['kind'], text: string): void
  showError(error: unknown): void
  dismiss(): void
} {
  const { t } = useI18n()
  const [notice, setNotice] = useState<AppNotice>()
  const timer = useRef<number | undefined>(undefined)
  const dismiss = useCallback((): void => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setNotice(undefined)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const flash = useCallback((kind: AppNotice['kind'], text: string): void => {
    window.clearTimeout(timer.current)
    setNotice({ kind, text })
    timer.current = window.setTimeout(dismiss, kind === 'success' ? 2800 : 6000)
  }, [dismiss])
  return {
    notice,
    flash,
    dismiss,
    showError: (error) => flash('error', toUserMessage(error, t('error.unknown')))
  }
}
