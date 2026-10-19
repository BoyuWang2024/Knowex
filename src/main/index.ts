/** Electron main entry point; lifecycle cleanup must close privileged services before the app quits. */
import { app, BrowserWindow, protocol, session, shell, webContents } from 'electron'
import { isYouTubeEmbed, YOUTUBE_CLIENT_REFERER } from '../shared/video/youtube-client'
import { serveLocalVideo } from './video/local-video-stream'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { registerWindowHandlers } from './ipc/register-window-handlers'
import { registerIpcHandlers } from './ipc/register-handlers'
import { registerMemoryChangeBroadcast } from './ipc/memory-change-broadcast'
import { installApplicationMenu } from './menu/application-menu'
import { ConfigStore } from './storage/config-store'
import { IPC_CHANNELS } from '../shared/contracts/channels'
import type { AppLanguage, AppSettingsPublic } from '../shared/domain/models'
import { CaptureShortcut } from './shortcuts/capture-shortcut'
import { ClipboardImageWatcher } from './clipboard/clipboard-image-watcher'
import { isTrustedRendererUrl } from './ipc/trusted-ipc-sender'

let cleanupBeforeQuit: (() => Promise<void>) | undefined
let quitAfterCleanup = false
const smokeTest = process.env.KNOWEX_SMOKE_TEST === '1'

// The media scheme can stream only main-process registered files. It never bypasses CSP.
protocol.registerSchemesAsPrivileged([{ scheme: 'knowex-media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }])

if (smokeTest) {
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('disable-gpu')
  app.commandLine.appendSwitch('disable-gpu-compositing')
  app.commandLine.appendSwitch('disable-gpu-sandbox')
  app.commandLine.appendSwitch('in-process-gpu')
  app.setPath('userData', join(tmpdir(), `knowex-smoke-${process.pid}`))
}

function createWindow(documentId?: string): BrowserWindow {
  const readerSmokeTest = process.env.KNOWEX_READER_SMOKE_TEST === '1'
  const window = new BrowserWindow({
    width: 1500,
    height: 960,
    minWidth: 980,
    minHeight: 680,
    show: false,
    frame: false,
    backgroundColor: '#f3f0e9',
    title: 'Knowex',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  window.once('ready-to-show', () => {
    if (!smokeTest) window.show()
  })
  if (smokeTest) {
    window.webContents.once('did-finish-load', () => {
      const expression = readerSmokeTest ? `
        (async () => {
          const waitFor = async (selector, timeout = 15000) => {
            const started = Date.now()
            while (Date.now() - started < timeout) {
              const element = document.querySelector(selector)
              if (element) return element
              await new Promise((resolve) => setTimeout(resolve, 100))
            }
            return null
          }
          if (!window.knowex || !document.querySelector('.app-shell')) return { ok: false, stage: 'shell' }
          const item = await waitFor('.document-item', 5000)
          if (!item) return { ok: false, stage: 'recent-document' }
          item.click()
          const canvas = await waitFor('.page-stage canvas[width]', 20000)
          const text = await waitFor('.textLayer span', 20000)
          let singleClickSafe = false
          if (text) {
            const box = text.getBoundingClientRect()
            text.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0, clientX: box.left + 2, clientY: box.top + 2 }))
            text.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, button: 0, clientX: box.left + 2, clientY: box.top + 2 }))
            await new Promise((resolve) => setTimeout(resolve, 100))
            singleClickSafe = !document.querySelector('.selection-toolbar')
            text.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0, clientX: box.left + 2, clientY: box.top + 2 }))
            const range = document.createRange()
            range.selectNodeContents(text)
            const selection = window.getSelection()
            selection?.removeAllRanges()
            selection?.addRange(range)
            text.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, button: 0, clientX: box.right, clientY: box.bottom }))
            text.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, button: 0, clientX: box.right, clientY: box.bottom }))
          }
          const selectionToolbar = await waitFor('.selection-toolbar', 3000)
          document.querySelector('.reader-shell')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 350 }))
          const contextMenu = await waitFor('.reader-context-menu', 3000)
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
          document.querySelector('[data-reader-split="vertical"]')?.click()
          const secondaryView = await waitFor('.secondary-view', 5000)
          const continuous = document.querySelector('[data-reader-mode="continuous"]')
          continuous?.click()
          await new Promise((resolve) => setTimeout(resolve, 700))
          const before = document.querySelector('.zoom-value')?.textContent
          const reader = document.querySelector('.reader-scroll')
          reader?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -100, clientX: 500, clientY: 400 }))
          await new Promise((resolve) => setTimeout(resolve, 700))
          const after = document.querySelector('.zoom-value')?.textContent
          return { ok: Boolean(canvas && text && singleClickSafe && selectionToolbar && contextMenu && secondaryView && document.querySelector('.reader-navigator') && document.querySelectorAll('.page-stage').length > 1 && before !== after), stage: 'reader', before, after }
        })()
      ` : "window.knowex ? Promise.all([window.knowex.workspace.get(), window.knowex.zotero.check(), window.knowex.skills.list()]).then(([workspace, zotero, skills]) => ({ ok: Boolean(document.querySelector('.app-shell') && typeof workspace.ready === 'boolean' && typeof zotero.state === 'string' && skills.filter(item => item.builtin && item.runnable).length === 7), stage: 'shell-and-bundled-skills' })) : { ok: false, stage: 'bridge' }"
      void window.webContents.executeJavaScript(expression)
        .then((result: { ok: boolean; stage: string; before?: string; after?: string }) => {
          console.log(result.ok ? `KNOWEX_${readerSmokeTest ? 'READER_' : ''}SMOKE_OK` : `KNOWEX_SMOKE_FAILED_AT_${result.stage}`, result.before && result.after ? `${result.before} -> ${result.after}` : '')
          app.exit(result.ok ? 0 : 1)
        })
        .catch((error) => {
          console.error('KNOWEX_SMOKE_FAILED', error)
          app.exit(1)
        })
    })
  }
  window.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // A blank, sandboxed portal window holds existing React DOM only. Never grant
    // the app preload to external pages or allow the portal to navigate away.
    if (url === 'about:blank' && frameName === 'knowex-research') return { action: 'allow', overrideBrowserWindowOptions: { width: 1050, height: 850, minWidth: 600, webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: undefined } } }

    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'https:') void shell.openExternal(parsed.toString())
    } catch {
      // Ignore malformed renderer navigation targets.
    }
    return { action: 'deny' }
  })
  window.webContents.on('did-create-window', (child) => {
    child.webContents.on('will-navigate', (event) => event.preventDefault())
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.once('closed', () => { if (!child.isDestroyed()) child.close() })
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedRendererUrl(url)) event.preventDefault()
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    const url = new URL(process.env.ELECTRON_RENDERER_URL)
    if (documentId) url.searchParams.set('document', documentId)
    void window.loadURL(url.toString())
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'), documentId ? { query: { document: documentId } } : {})
  }

  return window
}

app.whenReady().then(async () => {
  // File renderers have no HTTP Referer. Identify only our own embedded player;
  // unrelated web traffic and third-party subframes must remain untouched.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube.com/embed/*', 'https://www.youtube-nocookie.com/embed/*'] }, (details, callback) => {
    const owner = details.webContentsId === undefined ? undefined : webContents.fromId(details.webContentsId)
    const headers = { ...details.requestHeaders }
    if (details.resourceType === 'subFrame' && owner && isTrustedRendererUrl(owner.getURL()) && isYouTubeEmbed(details.url)) {
      for (const key of Object.keys(headers)) if (key.toLowerCase() === 'referer') delete headers[key]
      headers.Referer = YOUTUBE_CLIENT_REFERER
    }
    callback({ requestHeaders: headers })
  })
  const config = new ConfigStore()
  let language = await config.getLanguage()
  let mainWindow: BrowserWindow | null = null
  const captureShortcut = new CaptureShortcut(() => mainWindow)
  const clipboardImages = new ClipboardImageWatcher(() => mainWindow)

  const applyLanguage = async (nextLanguage: AppLanguage): Promise<void> => {
    language = nextLanguage
    await config.setLanguage(nextLanguage)
    if (!mainWindow || mainWindow.isDestroyed()) return
    installApplicationMenu({ window: mainWindow, language, onLanguageChange: applyLanguage })
    mainWindow.webContents.send(IPC_CHANNELS.languageChanged, language)
  }

  const openWindow = (documentId?: string): BrowserWindow => {
    const window = createWindow(documentId)
    mainWindow = window
    installApplicationMenu({ window, language, onLanguageChange: applyLanguage })
    window.on('focus', () => { mainWindow = window })
    window.on('closed', () => {
      if (mainWindow === window) mainWindow = BrowserWindow.getAllWindows().find(candidate => !candidate.isDestroyed() && isTrustedRendererUrl(candidate.webContents.getURL())) ?? null
    })
    return window
  }

  const applyAppSettings = async (settings: AppSettingsPublic): Promise<void> => {
    captureShortcut.apply(settings.captureShortcut)
  }

  const services = registerIpcHandlers({ config, onLanguageChanged: applyLanguage, onAppSettingsChanged: applyAppSettings })
  registerWindowHandlers(services, openWindow)
  const stopMemoryBroadcast = registerMemoryChangeBroadcast(services.memoryEvents)
  protocol.handle('knowex-media', request => serveLocalVideo(request, id => services.video.localVideoPath(id)))
  await services.maintenance.start()
  const memorySettings = await services.memorySettings.getSettings().catch(() => undefined)
  if (memorySettings?.enabled && memorySettings.backgroundExtraction.enabled && !memorySettings.backgroundExtraction.paused && memorySettings.extractionConnectionId) {
    await services.memoryJobRunner.start().catch((error) => console.warn('Memory extraction startup disabled:', error))
  }
  openWindow()
  clipboardImages.start()
  const appSettings = await config.getAppSettings()
  try { captureShortcut.apply(appSettings.captureShortcut) } catch (error) { console.warn(error) }
  cleanupBeforeQuit = async () => {
    stopMemoryBroadcast()
    captureShortcut.dispose()
    clipboardImages.dispose()
    await services.dispose()
    await services.maintenance.dispose()
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', (event) => {
  if (quitAfterCleanup || !cleanupBeforeQuit) return
  event.preventDefault()
  void cleanupBeforeQuit().finally(() => {
    quitAfterCleanup = true
    app.quit()
  })
})
