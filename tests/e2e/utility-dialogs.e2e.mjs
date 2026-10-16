/** Remaining utility dialogs use real Electron UI and controlled read-only IPC.
 * No Zotero client/library is modified; nested settings must retain sync choices. */
import { test, expect, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

async function prepare({ page, app }) {
  await finishOnboarding(page)
  await page.evaluate(async () => {
    const preferences = await window.knowex.preferences.get()
    await window.knowex.preferences.save({ ...preferences, zoteroAutoSync: false, appearance: { ...preferences.appearance, theme: 'dark' } })
  })
  await page.reload()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
}

test('Zotero read-only connection dialog traps focus and supports bilingual retry and Escape', async ({ knowex }, testInfo) => {
  const { page, app } = knowex
  await prepare(knowex)
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('zotero:check'); ipcMain.removeHandler('zotero:list')
    globalThis.utilityZoteroReady = false
    ipcMain.handle('zotero:check', () => ({ state: globalThis.utilityZoteroReady ? 'ready' : 'offline', message: 'Synthetic status' }))
    ipcMain.handle('zotero:list', () => [])
  })
  for (const language of ['zh-CN', 'en-US']) {
    await page.evaluate(language => window.knowex.language.set(language), language)
    const opener = page.getByRole('button', { name: language === 'zh-CN' ? '从 Zotero 打开' : 'Open from Zotero', exact: true })
    await opener.click()
    const dialog = page.locator('.zotero-dialog')
    await expect(dialog).toBeVisible()
    expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true)
    const close = dialog.getByRole('button', { name: language === 'zh-CN' ? '关闭' : 'Close', exact: true }).last()
    await close.focus(); await page.keyboard.press('Tab')
    expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true)
    await app.evaluate(() => { globalThis.utilityZoteroReady = true })
    await dialog.locator('.dialog-actions .primary').click()
    await expect(dialog.locator('.zotero-status')).toHaveClass(/ready/)
    for (const sample of await textContrasts(dialog, 'h2, strong, p, button')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
    await page.screenshot({ path: testInfo.outputPath(`zotero-${language}.png`) })
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(opener).toBeFocused()
  }
  expect(knowex.errors).toEqual([])
})

test('Zotero sync choices survive configuring the Web connection in a nested settings dialog', async ({ knowex }, testInfo) => {
  const { app, page } = knowex
  await prepare(knowex)
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('zotero:check'); ipcMain.removeHandler('zotero:list'); ipcMain.removeHandler('zotero:sync-preference-get')
    ipcMain.handle('zotero:check', () => ({ state: 'ready', message: 'Synthetic status' }))
    ipcMain.handle('zotero:list', () => [{ key: 'ABCDEFGH', title: 'Synthetic Zotero paper', attachmentTitle: 'PDF', filename: 'paper.pdf', contentType: 'application/pdf' }])
    ipcMain.handle('zotero:sync-preference-get', () => ({ configured: false, options: { importAnnotations: true, exportKnowex: false } }))
  })
  await page.getByRole('button', { name: '从 Zotero 打开', exact: true }).click()
  await page.locator('.zotero-dialog .zotero-tree-item').click()
  const sync = page.locator('.zotero-sync-dialog')
  await sync.getByRole('checkbox').nth(0).uncheck()
  await sync.getByRole('checkbox').nth(1).check()
  await sync.getByRole('button', { name: '配置回写权限', exact: true }).click()
  const settings = page.locator('.settings-dialog')
  await expect(settings).toBeVisible()
  const userId = settings.locator('input:not([type="password"])').first()
  await userId.click()
  await userId.fill('123456')
  await page.keyboard.press('Escape')
  await expect(settings).toHaveCount(0)
  await expect(sync).toBeVisible()
  await expect(sync.getByRole('checkbox').nth(0)).not.toBeChecked()
  await expect(sync.getByRole('checkbox').nth(1)).toBeChecked()
  await expect(sync.locator('.dialog-actions .primary')).toBeDisabled()
  await expect(sync.locator('.dialog-actions .primary')).toBeInViewport({ ratio: 1 })
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await expect(sync.locator('.dialog-actions .primary')).toBeInViewport({ ratio: 1 })
  for (const sample of await textContrasts(sync, 'h2, strong, p, small, button:enabled')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('zotero-sync-dark-english.png') })
  await page.keyboard.press('Escape')
  await expect(sync).toHaveCount(0)
  expect(knowex.errors).toEqual([])
})

test('file paths ignore closed requests, expose retry and keep keyboard focus inside', async ({ knowex }, testInfo) => {
  const { app, page } = knowex
  await prepare(knowex)
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('workspace:paths')
    globalThis.utilityPathsRequests = []
    ipcMain.handle('workspace:paths', () => new Promise((resolve, reject) => globalThis.utilityPathsRequests.push({ resolve, reject })))
  })
  const open = () => app.evaluate(({ Menu, BrowserWindow }) => {
    const item = Menu.getApplicationMenu().getMenuItemById('tools').submenu.items.find(item => item.label === 'Local File Paths…')
    item.click(item, BrowserWindow.getAllWindows()[0])
  })
  const resolve = (index, name) => app.evaluate((_, { index, name }) => globalThis.utilityPathsRequests[index].resolve({ workspacePath: name, notesDirectory: name + '/notes', temporaryDirectory: name + '/temp', recycleBinIndexPath: name + '/trash', documentNotePath: null }), { index, name })
  const dialog = page.locator('.storage-paths-dialog')
  await open()
  await expect.poll(() => app.evaluate(() => globalThis.utilityPathsRequests.length)).toBe(1)
  await dialog.locator('.dialog-actions').getByRole('button', { name: 'Close', exact: true }).click()
  await open()
  await expect.poll(() => app.evaluate(() => globalThis.utilityPathsRequests.length)).toBe(2)
  await resolve(1, 'Current fixture workspace')
  await expect(dialog).toContainText('Current fixture workspace')
  await resolve(0, 'Stale fixture workspace')
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await expect(dialog).not.toContainText('Stale fixture workspace')
  await expect(dialog).toContainText('Current fixture workspace')
  const close = dialog.locator('.dialog-actions').getByRole('button', { name: 'Close', exact: true })
  await close.focus(); await page.keyboard.press('Tab')
  expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0)
  await open()
  await expect.poll(() => app.evaluate(() => globalThis.utilityPathsRequests.length)).toBe(3)
  await app.evaluate(() => globalThis.utilityPathsRequests[2].reject(new Error('Synthetic paths unavailable')))
  await expect(dialog.getByRole('alert')).toContainText('Synthetic paths unavailable')
  await dialog.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.utilityPathsRequests.length)).toBe(4)
  await resolve(3, 'Recovered fixture workspace')
  await expect(dialog).toContainText('Recovered fixture workspace')
  for (const sample of await textContrasts(dialog, 'h2, .path-row span, code, button:enabled')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('paths-dark-english.png') })
  expect(knowex.errors).toEqual([])
})
