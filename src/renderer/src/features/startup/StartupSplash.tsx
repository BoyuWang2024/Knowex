/** Branded startup status. App supplies lifecycle, language and inherited theme;
 * decorative motion is separate from the live status and never fakes progress. */
import type { CSSProperties } from 'react'
import type { AppLanguage } from '@shared/domain/models'
import { STARTUP_EXIT_MS, type StartupPhase } from './useStartupTransition'

export function StartupSplash({ phase, language }: { phase: StartupPhase; language: AppLanguage }): React.JSX.Element | null {
  if (phase === 'complete') return null
  return (
    <div className="startup-splash" data-testid="startup-splash" data-phase={phase}
      style={{ '--startup-exit-duration': `${STARTUP_EXIT_MS}ms` } as CSSProperties}>
      <div className="startup-content">
        <div className="startup-emblem" aria-hidden="true"><div className="startup-mark">K</div></div>
        <strong className="startup-title">Knowex</strong>
        <p className="startup-status" role="status" aria-live="polite">{language === 'en-US' ? 'Opening your workspace…' : '正在打开工作空间…'}</p>
        <div className="startup-track" aria-hidden="true"><span /></div>
      </div>
    </div>
  )
}
