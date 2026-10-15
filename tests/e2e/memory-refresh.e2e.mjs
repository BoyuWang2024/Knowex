/** Renderer refresh ownership under controlled IPC summaries. These fixtures
 * test stale/failed responses without claiming database or provider coverage. */
import { test, expect, finishOnboarding } from './fixtures.mjs'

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
