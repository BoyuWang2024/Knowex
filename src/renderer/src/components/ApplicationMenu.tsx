/** Keyboard-accessible header buttons open the authoritative native menus.
 * This component owns popup presentation state, never application commands. */
import { useRef, useState } from 'react'
import type { MenuGroup } from '@shared/domain/menu'
import { useI18n } from '../i18n/I18nProvider'

export function ApplicationMenu({ onError }: { onError(error: unknown): void }): React.JSX.Element {
  const { language } = useI18n()
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const [openGroup, setOpenGroup] = useState<MenuGroup>()
  const labels = language === 'en-US' ? ['File', 'Window', 'Tools', 'Help'] : ['文件', '窗口', '工具', '帮助']
  const open = async (group: MenuGroup, button: HTMLButtonElement): Promise<void> => {
    const bounds = button.getBoundingClientRect()
    setOpenGroup(group)
    try { await window.knowex.menu.open({ group, x: Math.max(0, Math.round(bounds.left)), y: Math.max(0, Math.round(bounds.bottom)) }) }
    catch (error) { onError(error) }
    finally { setOpenGroup(undefined) }
  }
  return <nav className="application-menu" aria-label={language === 'en-US' ? 'Application menu' : '应用菜单'}>
    {(['file', 'window', 'tools', 'help'] as MenuGroup[]).map((group, index) => <button
      key={group} type="button" className="button" ref={element => { buttons.current[index] = element }}
      aria-haspopup="menu" aria-expanded={openGroup === group}
      onClick={event => void open(group, event.currentTarget)}
      onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); void open(group, event.currentTarget) }
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); buttons.current[(index + (event.key === 'ArrowRight' ? 1 : 3)) % 4]?.focus() }
        if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); buttons.current[event.key === 'Home' ? 0 : 3]?.focus() }
      }}>{labels[index]}</button>)}
  </nav>
}
