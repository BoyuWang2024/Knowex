/** Shared non-modal operation feedback. Callers report success only after their
 * operation resolves; useNotice owns replacement, timeout and unmount cleanup. */
import { CheckCircle2, TriangleAlert } from 'lucide-react'
import type { AppNotice } from '../app/hooks/useNotice'
export function NoticeToast({ notice }: { notice?: AppNotice }): React.JSX.Element | null {
  if (!notice) return null
  return <div className={`toast ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} aria-live={notice.kind === 'error' ? 'assertive' : 'polite'}>
    {notice.kind === 'error' ? <TriangleAlert size={17} /> : <CheckCircle2 size={17} />}{notice.text}
  </div>
}
