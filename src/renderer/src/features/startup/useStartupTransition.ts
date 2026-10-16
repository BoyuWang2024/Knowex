/** One-way renderer startup transition, driven by App's real initialization.
 * A timer owns removal so disabled/interrupted CSS cannot strand the curtain. */
import { useEffect, useState } from 'react'

export type StartupPhase = 'loading' | 'exiting' | 'complete'
export const STARTUP_EXIT_MS = 180

export function useStartupTransition(ready: boolean): StartupPhase {
  const [phase, setPhase] = useState<StartupPhase>('loading')

  useEffect(() => {
    if (!ready) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    setPhase('exiting')
    // No minimum loading time: fast startup pays only for the short crossfade.
    const timer = window.setTimeout(() => setPhase('complete'), motion.matches ? 0 : STARTUP_EXIT_MS)
    const reduceMotion = (): void => { if (motion.matches) setPhase('complete') }
    motion.addEventListener('change', reduceMotion)
    return () => {
      window.clearTimeout(timer)
      motion.removeEventListener('change', reduceMotion)
    }
  }, [ready])

  return phase
}
