/** Real canonical-save notifications and controlled IPC summary fixtures cover
 * refresh ownership. Synthetic activity events do not claim provider coverage. */
import { test, expect, finishOnboarding } from './fixtures.mjs'

test('committed Memory facts refresh an open search without replacing its correction draft', async ({ knowex }) => {
  const { page } = knowex
  await finishOnboarding(page)
  await page.evaluate(async () => {
    await window.knowex.memory.saveSettings({ ...await window.knowex.memory.getSettings(), enabled: true })
    await window.knowex.memory.remember({ layer: 'profile', claim: 'Synthetic original preference', kind: 'preference' })
  })
  await page.getByRole('button', { name: '记忆', exact: true }).click()
  await page.getByRole('tab', { name: '搜索', exact: true }).click()
  await expect(page.locator('.memory-detail h3')).toHaveText('Synthetic original preference')
  await page.getByRole('textbox', { name: '搜索记忆', exact: true }).fill('Synthetic')
  await page.locator('.memory-detail').getByRole('button', { name: '修正', exact: true }).click()
  const draft = page.locator('.memory-fact-form textarea')
  await draft.fill('Synthetic unsaved correction')
  await page.evaluate(() => window.knowex.memory.remember({ layer: 'profile', claim: 'Synthetic background addition', kind: 'fact' }))
  await expect(page.locator('.memory-list-pane')).toContainText('Synthetic background addition')
  await expect(draft).toHaveValue('Synthetic unsaved correction')
  await expect(page.getByRole('textbox', { name: '搜索记忆', exact: true })).toHaveValue('Synthetic')
  await expect(page.locator('.memory-detail h3')).toHaveText('Synthetic original preference')
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await page.evaluate(() => window.knowex.memory.remember({ layer: 'profile', claim: 'Synthetic English addition', kind: 'fact' }))
  await expect(page.locator('.memory-list-pane')).toContainText('Synthetic English addition')
  await expect(draft).toHaveValue('Synthetic unsaved correction')
  expect(knowex.errors).toEqual([])
})

test('activity notifications refresh an open panel without a manual refresh', async ({ knowex }) => {
  const { app, page } = knowex
  await prepare(knowex)
  await page.getByRole('tab', { name: '活动', exact: true }).click()
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.memoryRefreshFixture.queued = 0
    globalThis.memoryRefreshFixture.activity = [{ id: 'fixture-event', kind: 'extraction', reasonCode: 'Synthetic background completion', createdAt: new Date().toISOString(), metadata: { state: 'succeeded', attempts: 1 } }]
    BrowserWindow.getAllWindows()[0].webContents.send('memory:activity-changed')
  })
  await expect(page.locator('.memory-activity-row')).toContainText('Synthetic background completion')
  await page.getByRole('tab', { name: '概览', exact: true }).click()
  await expect(queue(page, '排队中')).toHaveText('0')
  expect(knowex.errors).toEqual([])
})

async function prepare({ app, page }) {
  await finishOnboarding(page)
  await page.evaluate(async () => {
    const settings = await window.knowex.memory.getSettings()
    await window.knowex.memory.saveSettings({ ...settings, enabled: true, injectIntoAI: true })
  })
  await app.evaluate(({ ipcMain }) => {
    globalThis.memoryRefreshFixture = { queued: 1, activity: [], failActivity: false, holdNext: false }
    ipcMain.removeHandler('memory:activity-summary'); ipcMain.removeHandler('memory:activity-list')
    ipcMain.handle('memory:activity-summary', () => {
      const state = globalThis.memoryRefreshFixture
      if (state.failActivity) throw new Error('Synthetic activity unavailable')
      const snapshot = { queued: state.queued }
      if (state.holdNext) {
        state.holdNext = false
        return new Promise(resolve => { globalThis.releaseMemoryRefresh = () => resolve(snapshot) })
      }
      return snapshot
    })
    ipcMain.handle('memory:activity-list', () => globalThis.memoryRefreshFixture.activity)
  })
  await page.getByRole('button', { name: '记忆', exact: true }).click()
  await expect(queue(page, '排队中')).toHaveText('1')
}
function queue(page, name) { return page.locator('.memory-overview > div').filter({ has: page.getByText(name, { exact: true }) }).locator('span') }
function refresh(page, name = '刷新') { return page.locator('.memory-center > .dialog-actions').getByRole('button', { name, exact: true }) }

test('the shared Memory refresh includes overview and activity in both languages', async ({ knowex }) => {
  const { app, page } = knowex; await prepare(knowex)
  await app.evaluate(() => { globalThis.memoryRefreshFixture.queued = 4 })
  await refresh(page).click(); await expect(queue(page, '排队中')).toHaveText('4')
  await page.getByRole('tab', { name: '活动', exact: true }).click()
  await expect(page.locator('.memory-activity-row')).toHaveCount(0)
  await app.evaluate(() => { globalThis.memoryRefreshFixture.activity = [{ id: 'fixture-job', kind: 'extraction', reasonCode: 'Synthetic refreshed job', createdAt: new Date().toISOString(), metadata: { state: 'succeeded', attempts: 1 } }] })
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await refresh(page, 'Refresh').focus(); await page.keyboard.press('Enter')
  await expect(page.locator('.memory-activity-row')).toContainText('Synthetic refreshed job')
  expect(knowex.errors).toEqual([])
})

test('an older Memory refresh cannot replace a newer snapshot', async ({ knowex }) => {
  const { app, page } = knowex; await prepare(knowex)
  await app.evaluate(() => { globalThis.memoryRefreshFixture.holdNext = true; globalThis.memoryRefreshFixture.queued = 2 })
  await refresh(page).click()
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.releaseMemoryRefresh))).toBe(true)
  await app.evaluate(() => { globalThis.memoryRefreshFixture.queued = 7 })
  await refresh(page).click(); await expect(queue(page, '排队中')).toHaveText('7')
  await app.evaluate(() => globalThis.releaseMemoryRefresh())
  await page.getByRole('tab', { name: '活动', exact: true }).click(); await page.getByRole('tab', { name: '概览', exact: true }).click()
  await expect(queue(page, '排队中')).toHaveText('7')
  expect(knowex.errors).toEqual([])
})

test('an unavailable activity summary preserves enabled Memory and can recover', async ({ knowex }) => {
  const { app, page } = knowex; await prepare(knowex)
  await app.evaluate(() => { globalThis.memoryRefreshFixture.failActivity = true })
  await refresh(page).click()
  await expect(page.locator('.memory-overview [role=status]')).toContainText('Synthetic activity unavailable')
  await expect(page.locator('.memory-status')).toHaveText('就绪')
  await expect(page.locator('.memory-overview > div').filter({ hasText: 'AI 注入' })).toContainText('开启')
  await expect(queue(page, '排队中')).toHaveText('1')
  await app.evaluate(() => { globalThis.memoryRefreshFixture.failActivity = false; globalThis.memoryRefreshFixture.queued = 9 })
  await refresh(page).click(); await expect(queue(page, '排队中')).toHaveText('9')
  await expect(page.locator('.memory-overview [role=status]')).toHaveCount(0)
  expect(knowex.errors).toEqual([])
})
