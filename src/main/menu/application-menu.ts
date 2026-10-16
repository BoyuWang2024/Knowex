/** Authoritative four-group desktop menu. The merged header opens these native
 * submenus so accelerators and window roles remain consistent across entry points. */
import { BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AppLanguage, MenuCommand } from '../../shared/domain/models'
import { showAboutDialog } from '../help/user-guide-service'

interface MenuOptions {
  window: BrowserWindow
  language: AppLanguage
  onLanguageChange(language: AppLanguage): Promise<void>
}

const labels = {
  'zh-CN': {
    file: '文件', open: '打开文件…', zotero: '从 Zotero 打开…', workspace: '选择工作区…', close: '关闭窗口', quit: '退出 Knowex',
    exportZotero: '导出当前文献笔记到 Zotero…', exa: 'Exa 文献检索…',
    view: '窗口', reload: '重新加载', devtools: '开发者工具', actualSize: '实际大小', zoomIn: '放大', zoomOut: '缩小', fullscreen: '全屏', left: '文献面板', right: '批注记录面板',
    previous: '上一页', next: '下一页',
    tools: '工具', capture: '框选区域', highlight: '文字高亮', note: '插入页面标签', memory: '记忆中心…', trash: '批注回收站…', storagePaths: '本地文件路径…', settings: '设置…', language: '语言', chinese: '简体中文', english: 'English',
    help: '帮助', userGuide: '用户指南', gettingStarted: '新手使用指南', about: '关于 Knowex', aboutMessage: '本地优先的科研文献阅读器\n版本 '
  },
  'en-US': {
    file: 'File', open: 'Open File…', zotero: 'Open from Zotero…', workspace: 'Choose Workspace…', close: 'Close Window', quit: 'Quit Knowex',
    exportZotero: 'Export Current Notes to Zotero…', exa: 'Exa Literature Search…',
    view: 'Window', reload: 'Reload', devtools: 'Developer Tools', actualSize: 'Actual Size', zoomIn: 'Zoom In', zoomOut: 'Zoom Out', fullscreen: 'Full Screen', left: 'Documents Panel', right: 'Annotations Panel',
    previous: 'Previous Page', next: 'Next Page',
    tools: 'Tools', capture: 'Capture Region', highlight: 'Highlight Text', note: 'Add Page Note', memory: 'Memory Center…', trash: 'Annotation Trash…', storagePaths: 'Local File Paths…', settings: 'Settings…', language: 'Language', chinese: '简体中文', english: 'English',
    help: 'Help', userGuide: 'User Guide', gettingStarted: 'Getting Started', about: 'About Knowex', aboutMessage: 'Local-first research document reader\nVersion '
  }
} as const

export function installApplicationMenu({ window, language, onLanguageChange }: MenuOptions): void {
  const t = labels[language]
  const send = (command: MenuCommand): void => {
    if (!window.isDestroyed()) window.webContents.send(IPC_CHANNELS.menuCommand, command)
  }

  const template: MenuItemConstructorOptions[] = [
    {
      id: 'file', label: t.file,
      submenu: [
        { label: t.open, accelerator: 'CmdOrCtrl+O', click: () => send('open-file') },
        { label: t.zotero, accelerator: 'CmdOrCtrl+Shift+O', click: () => send('open-zotero') },
        { label: t.exportZotero, click: () => send('export-zotero') },
        { label: t.workspace, click: () => send('choose-workspace') },
        { type: 'separator' },
        { label: language === 'en-US' ? 'Close Document Tab' : '关闭文献标签', accelerator: 'CmdOrCtrl+W', click: () => send('close-document') },
        { label: t.close, role: 'close', accelerator: 'CmdOrCtrl+Shift+W' },
        { label: t.quit, role: 'quit' }
      ]
    },
    {
      id: 'window', label: t.view,
      submenu: [
        { label: t.left, accelerator: 'CmdOrCtrl+Shift+L', click: () => send('toggle-left-sidebar') },
        { label: t.right, accelerator: 'CmdOrCtrl+Shift+R', click: () => send('toggle-right-sidebar') },
        { label: t.previous, accelerator: 'Alt+Left', click: () => send('previous-page') },
        { label: t.next, accelerator: 'Alt+Right', click: () => send('next-page') },
        { label: language === 'en-US' ? 'Next Document Tab' : '下一文献标签', accelerator: 'Ctrl+Tab', click: () => send('next-document') },
        { label: language === 'en-US' ? 'Previous Document Tab' : '上一文献标签', accelerator: 'Ctrl+Shift+Tab', click: () => send('previous-document') },
        { type: 'separator' },
        { label: t.reload, role: 'reload' }, { label: t.devtools, role: 'toggleDevTools' },
        { type: 'separator' }, { label: t.actualSize, role: 'resetZoom' }, { label: t.zoomIn, role: 'zoomIn' }, { label: t.zoomOut, role: 'zoomOut' },
        { type: 'separator' }, { label: t.fullscreen, role: 'togglefullscreen' }
      ]
    },
    {
      id: 'tools', label: t.tools,
      submenu: [
        { label: t.capture, accelerator: 'CmdOrCtrl+Shift+S', click: () => send('capture-region') },
        { label: t.highlight, accelerator: 'CmdOrCtrl+Shift+H', click: () => send('highlight-text') },
        { label: t.note, accelerator: 'CmdOrCtrl+Shift+N', click: () => send('add-page-note') },
        { type: 'separator' },
        { label: t.exa, click: () => send('open-exa') },
        { label: t.memory, accelerator: 'CmdOrCtrl+Shift+M', click: () => send('show-memory-center') },
        { label: language === 'en-US' ? 'Research Skills…' : '科研 Skills…', accelerator: 'CmdOrCtrl+Shift+K', click: () => send('show-skills') },
        { label: t.trash, click: () => send('show-trash') },
        { label: t.storagePaths, click: () => send('show-storage-paths') },
        { label: t.settings, accelerator: 'CmdOrCtrl+,', click: () => send('settings') },
        { type: 'separator' },
        {
          label: t.language,
          submenu: [
            { label: t.chinese, type: 'radio', checked: language === 'zh-CN', click: () => void onLanguageChange('zh-CN') },
            { label: t.english, type: 'radio', checked: language === 'en-US', click: () => void onLanguageChange('en-US') }
          ]
        }
      ]
    },
    {
      id: 'help', label: t.help,
      submenu: [
        { label: t.userGuide, click: () => send('show-user-guide') },
        { label: t.gettingStarted, click: () => send('show-onboarding') },
        { type: 'separator' },
        { label: t.about, click: () => void showAboutDialog(window.webContents, language) }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
  if (process.platform !== 'darwin') {
    // Keep accelerators registered while preventing a second menu row, including Alt.
    window.setAutoHideMenuBar(false)
    window.setMenuBarVisibility(false)
  }
}
