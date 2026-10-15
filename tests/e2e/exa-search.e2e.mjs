/** Real Exa renderer with controlled IPC responses exercises late search/body
 * receipts, IME input and modal recovery; no Exa key or network request is used. */
import { test, expect, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

async function prepare({ app, page }) {
  await finishOnboarding(page)
  await app.evaluate(({ ipcMain }) => {
    globalThis.exaSearchCalls = []
    globalThis.exaSearchPending = []
    globalThis.exaContentPending = []
    globalThis.exaConfigured = true
    globalThis.exaSettingsError = false
    for (const channel of ['exa:get-settings', 'exa:search', 'exa:get-content', 'exa:open-source']) ipcMain.removeHandler(channel)
    ipcMain.handle('exa:get-settings', () => {
      if (globalThis.exaSettingsError) throw new Error('Synthetic configuration read failed')
      return { configured: globalThis.exaConfigured }
    })
    ipcMain.handle('exa:search', (_, input) => {
      globalThis.exaSearchCalls.push(input)
      return new Promise(resolve => globalThis.exaSearchPending.push(() => resolve({ query: input.query, mode: input.mode,
        results: [1, 2].map(index => ({ id: `${input.query}-${index}`, title: `${input.query} source ${index}`, url: `https://example.org/${encodeURIComponent(input.query)}/${index}`, highlights: ['Synthetic evidence'] }))
      })))
    })
    ipcMain.handle('exa:get-content', (_, { url }) => new Promise(resolve => globalThis.exaContentPending.push(() => resolve({ source: { id: url, title: url, url, highlights: [] }, text: `Body for ${url}`, retrievedAt: new Date().toISOString() }))))
    ipcMain.handle('exa:open-source', () => { throw new Error('Synthetic browser open failed') })
  })
}

async function openResearch(app) {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('menu:command', 'open-exa'))
}

test('new searches supersede pending bodies and keep later query drafts intact', async ({ knowex }) => {
  const { app, page } = knowex
  await prepare(knowex)
  await openResearch(app)
  const panel = page.locator('.exa-search-panel'), query = panel.getByRole('textbox')
  await query.fill('First query')
  await query.evaluate(element => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true })))
  expect(await app.evaluate(() => globalThis.exaSearchCalls.length)).toBe(0)
  // Two events in one JS task test the synchronous guard, before React renders.
  await panel.getByRole('button', { name: '搜索', exact: true }).evaluate(button => { button.click(); button.click() })
  await expect.poll(() => app.evaluate(() => globalThis.exaSearchCalls.length)).toBe(1)
  await query.fill('Later query draft')
  await app.evaluate(() => globalThis.exaSearchPending[0]())
  await expect(query).toHaveValue('Later query draft')
  await expect(panel.getByRole('status')).toContainText('First query')
  await panel.getByRole('button', { name: '抓取正文', exact: true }).first().click()
  await expect.poll(() => app.evaluate(() => globalThis.exaContentPending.length)).toBe(1)
  await query.fill('Second query')
  await query.press('Enter')
  await expect.poll(() => app.evaluate(() => globalThis.exaSearchPending.length)).toBe(2)
  await app.evaluate(() => globalThis.exaSearchPending[1]())
  await expect(panel).toContainText('Second query source 1')
  await app.evaluate(() => globalThis.exaContentPending[0]())
  await expect(panel).toBeVisible()
  await expect(page.locator('.exa-source-page')).toHaveCount(0)
  await panel.getByRole('button', { name: '抓取正文', exact: true }).nth(0).click()
  await panel.getByRole('button', { name: '抓取正文', exact: true }).nth(1).click()
  await expect.poll(() => app.evaluate(() => globalThis.exaContentPending.length)).toBe(3)
  await app.evaluate(() => globalThis.exaContentPending[2]())
  const source = page.locator('.exa-source-page')
  await expect(source).toContainText('Second query source 2')
  await app.evaluate(() => globalThis.exaContentPending[1]())
  await expect(source).toContainText('Second query source 2')
  await source.getByRole('button', { name: '打开原文', exact: true }).click()
  await expect(source.getByRole('alert')).toContainText('Synthetic browser open failed')
  await source.getByRole('button', { name: '返回检索结果', exact: true }).click()
  await expect(query).toHaveValue('Second query')
  expect(knowex.errors).toEqual([])
})

test('configuration failures stay visible and the dark English modal supports keyboard recovery', async ({ knowex }, testInfo) => {
  const { app, page } = knowex
  await prepare(knowex)
  await app.evaluate(() => { globalThis.exaConfigured = false })
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '外观' }) }).click()
  await page.getByRole('combobox', { name: '界面主题', exact: true }).selectOption('dark')
  await page.locator('.settings-pane-actions .primary').click()
  await expect(page.locator('.settings-saved')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ width: 980, height: 680 }))
  const previous = page.locator('.application-menu button').first()
  await previous.focus()
  await openResearch(app)
  const dialog = page.getByRole('dialog', { name: 'Web Research' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  const refresh = dialog.getByRole('button', { name: 'Check again', exact: true })
  await expect(refresh).toBeFocused()
  await app.evaluate(() => { globalThis.exaSettingsError = true })
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('Synthetic configuration read failed')
  await app.evaluate(() => { globalThis.exaSettingsError = false; globalThis.exaConfigured = true })
  await refresh.click()
  await expect(dialog.getByRole('textbox')).toBeVisible()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  for (const sample of await textContrasts(dialog, 'h2, button:not(:disabled), summary')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('exa-search-dark-minimum.png') })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(previous).toBeFocused()
  expect(knowex.errors).toEqual([])
})
