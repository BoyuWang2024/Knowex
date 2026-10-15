/** Real renderer/menu/IPC lifecycle checks with controlled Trash responses.
 * Fixtures isolate delayed reads and failed cleanup; repository/filesystem
 * durability is covered separately by region-service.test.ts. */
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

async function prepare({ app, page, workspace }, englishDark = false) {
  await finishOnboarding(page)
  await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  if (englishDark) {
    await page.getByTitle('设置', { exact: true }).click()
    await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '外观' }) }).click()
    await page.getByRole('combobox', { name: '界面主题', exact: true }).selectOption('dark')
    await page.locator('.settings-pane-actions .primary').click()
    await expect(page.locator('.settings-saved')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.memory-entry.button')).toHaveCSS('background-color', 'rgb(25, 31, 48)')
    await page.evaluate(() => window.knowex.language.set('en-US'))
    await expect(page.locator('.application-menu')).toContainText('Tools')
  }
  await app.evaluate(({ Menu, BrowserWindow, ipcMain }) => {
    const parent = Menu.getApplicationMenu().getMenuItemById('tools')
    parent.submenu.popup = options => {
      const item = parent.submenu.items.find(item => /批注回收站|Annotation Trash/.test(item.label))
      item.click(item, BrowserWindow.getAllWindows()[0]); options.callback?.()
    }
    globalThis.trashFixture = { entries: [], mode: 'ok', purges: [] }
    ipcMain.removeHandler('region:trash-list')
    ipcMain.handle('region:trash-list', () => {
      const state = globalThis.trashFixture
      if (state.mode === 'fail') throw new Error('Synthetic Trash read failure')
      const snapshot = structuredClone(state.entries)
      if (state.mode === 'hold') return new Promise(resolve => { globalThis.releaseTrashRead = () => resolve(snapshot) })
      return snapshot
    })
    ipcMain.removeHandler('region:purge')
    ipcMain.handle('region:purge', (_, id) => {
      globalThis.trashFixture.purges.push(id)
      return new Promise(resolve => { globalThis.releaseTrashPurge = () => {
        globalThis.trashFixture.entries = globalThis.trashFixture.entries.filter(entry => entry.region.note.id !== id)
        resolve()
      } })
    })
  })
}

function entry(id, title, pending = false) {
  const createdAt = new Date().toISOString()
  return { deletedAt: createdAt, purgeAfter: new Date(Date.now() + 30 * 86_400_000).toISOString(), purgePending: pending,
    region: { asset: { id: `asset-${id}`, kind: 'note', createdAt, anchor: { documentId: 'synthetic-document', pageOrSlide: 1, rect: { x: .1, y: .1, width: .2, height: .1 }, zoomAtCapture: 1 } },
      note: { id, assetId: `asset-${id}`, title, annotation: 'Synthetic note', tags: [], conversation: [], updatedAt: createdAt } } }
}

test('Trash retains the last list on failure and ignores a closed view response', async ({ knowex }) => {
  const { page, app } = knowex
  await prepare(knowex)
  await app.evaluate((_, entries) => { globalThis.trashFixture.entries = entries }, [entry('old', '旧的合成笔记')])
  const open = page.locator('.application-menu').getByRole('button', { name: '工具', exact: true })
  const dialog = page.locator('.trash-dialog')
  await open.click()
  await expect(dialog).toContainText('旧的合成笔记')
  await app.evaluate(() => { globalThis.trashFixture.mode = 'fail' })
  await dialog.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('Synthetic Trash read failure')
  await expect(dialog.locator('.trash-page-row')).toHaveCount(1)
  await expect(dialog.locator('.trash-page-empty')).toHaveCount(0)
  await app.evaluate(() => { globalThis.trashFixture.mode = 'hold' })
  await dialog.getByRole('button', { name: '刷新', exact: true }).click()
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.releaseTrashRead))).toBe(true)
  await expect(dialog.getByRole('status')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(open).toBeFocused()
  await app.evaluate((_, entries) => { globalThis.trashFixture.mode = 'ok'; globalThis.trashFixture.entries = entries }, [entry('new', '新的合成笔记')])
  await open.click()
  await expect(dialog).toContainText('新的合成笔记')
  await app.evaluate(() => globalThis.releaseTrashRead())
  await expect(dialog.locator('.trash-page-row')).toHaveCount(1)
  await expect(dialog).not.toContainText('旧的合成笔记')
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  expect(knowex.errors).toEqual([])
})

test('pending cleanup is retryable, prevents restoration and fits a dark minimum-size window', async ({ knowex }, testInfo) => {
  const { page, app } = knowex
  await prepare(knowex, true)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ width: 980, height: 680 }))
  const rows = Array.from({ length: 16 }, (_, index) => entry(`item-${index}`, `Synthetic annotation ${index}: ${'long title '.repeat(10)}`, index === 0))
  await app.evaluate((_, entries) => { globalThis.trashFixture.entries = entries }, rows)
  const open = page.locator('.application-menu').getByRole('button', { name: 'Tools', exact: true })
  await open.click()
  const dialog = page.locator('.trash-dialog'), row = dialog.locator('.trash-page-row').first()
  await expect(row.getByRole('button', { name: 'Restore annotation', exact: true })).toBeDisabled()
  await expect(row.getByRole('button', { name: 'Retry cleanup', exact: true })).toBeEnabled()
  await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
  const footer = dialog.locator('.dialog-actions button')
  await footer.focus(); await page.keyboard.press('Tab')
  await expect(dialog.locator('.dialog-header button')).toBeFocused()
  const layout = await dialog.evaluate(element => {
    const rect = element.getBoundingClientRect(), list = element.querySelector('.trash-page-list')
    const footer = element.querySelector('.dialog-actions').getBoundingClientRect()
    return { overflow: element.scrollWidth > element.clientWidth + 1, scrolls: list.scrollHeight > list.clientHeight, footerVisible: footer.bottom <= innerHeight && footer.bottom <= rect.bottom }
  })
  expect(layout).toEqual({ overflow: false, scrolls: true, footerVisible: true })
  for (const sample of await textContrasts(dialog, 'h2, .trash-toolbar strong, .trash-toolbar small, .trash-page-copy strong, .trash-page-copy small, .trash-cleanup-status, button:not(:disabled)')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('trash-dark-minimum.png') })
  await row.getByRole('button', { name: 'Retry cleanup', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.trashFixture.purges)).toEqual(['item-0'])
  await expect(footer).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Refresh', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await page.locator('.trash-backdrop').click({ position: { x: 2, y: 2 } })
  await expect(dialog).toBeVisible()
  await app.evaluate(() => globalThis.releaseTrashPurge())
  await expect(dialog.locator('.trash-page-row')).toHaveCount(15)
  await expect(footer).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
  expect(knowex.errors).toEqual([])
})
