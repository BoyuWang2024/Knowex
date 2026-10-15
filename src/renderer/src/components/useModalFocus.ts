/** Shared modal keyboard lifecycle for settings and feature dialogs. Only the
 * topmost dialog traps focus; closing restores the invoking control so nested
 * dialogs and keyboard-only navigation retain a predictable place. */
import { useEffect, useRef } from 'react'

const activeDialogs: HTMLElement[] = []
const focusableSelector = 'button, a[href], input, select, textarea, [tabindex]'

export function useModalFocus(open: boolean, onClose: () => void, dismissible = true) {
  const ref = useRef<HTMLElement>(null)
  const latest = useRef({ onClose, dismissible })
  latest.current = { onClose, dismissible }

  useEffect(() => {
    const dialog = ref.current
    if (!open || !dialog) return
    const document = dialog.ownerDocument
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    const controls = (): HTMLElement[] => Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
      .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[hidden], [inert]') && element.getClientRects().length > 0)
    const focusFirst = (): void => (controls()[0] ?? dialog).focus()
    const isTopmost = (): boolean => activeDialogs.at(-1) === dialog
    activeDialogs.push(dialog)
    dialog.tabIndex = -1
    focusFirst()

    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isTopmost() || event.defaultPrevented) return
      if (event.key === 'Escape' && latest.current.dismissible) {
        event.preventDefault()
        event.stopPropagation()
        latest.current.onClose()
      } else if (event.key === 'Tab') {
        const items = controls()
        const current = document.activeElement
        if (!items.length) {
          event.preventDefault()
          dialog.focus()
        } else if (event.shiftKey && (current === items[0] || !dialog.contains(current))) {
          event.preventDefault()
          items.at(-1)!.focus()
        } else if (!event.shiftKey && (current === items.at(-1) || !dialog.contains(current))) {
          event.preventDefault()
          items[0].focus()
        }
      }
    }
    const onFocus = (event: FocusEvent): void => {
      if (isTopmost() && event.target instanceof Node && !dialog.contains(event.target)) focusFirst()
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('focusin', onFocus)
    return () => {
      const wasTopmost = isTopmost()
      const index = activeDialogs.lastIndexOf(dialog)
      if (index >= 0) activeDialogs.splice(index, 1)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('focusin', onFocus)
      if (wasTopmost && previous?.isConnected) previous.focus()
    }
  }, [open])
  return ref
}
