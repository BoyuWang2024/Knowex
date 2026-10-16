/** Synthetic Memory notifications exercise user-operation ownership in the real
 * dialog. Background reads must not swallow clicks or erase actionable failures. */
import { test, expect, finishOnboarding } from './fixtures.mjs'

async function notifyActivity(app) {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('memory:activity-changed'))
}
async function renderFrame(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

test('background backfill reads leave actions enabled and preserve a newer failure', async ({ knowex }) => {
  const { app, page } = knowex
  await finishOnboarding(page)
  await app.evaluate(({ ipcMain }) => {
    for (const channel of ['memory:backfill-status', 'memory:backfill-preview', 'memory:backfill-start']) ipcMain.removeHandler(channel)
    globalThis.feedbackStatusReads = 0; globalThis.feedbackStatusReplies = []
    ipcMain.handle('memory:backfill-status', () => {
      if (++globalThis.feedbackStatusReads === 1) return { id: 'idle', state: 'idle', queued: 0, skipped: 0 }
      return new Promise(resolve => globalThis.feedbackStatusReplies.push(resolve))
    })
    ipcMain.handle('memory:backfill-preview', () => ({ id: 'preview', state: 'preview', counts: { eligible: 1 }, items: [{ documentId: 'doc', regionId: 'note', kind: 'annotation', reasonCode: 'eligible', eligible: true }] }))
    ipcMain.handle('memory:backfill-start', () => { throw new Error('Synthetic consent changed; preview again.') })
  })
  await page.getByRole('button', { name: '记忆', exact: true }).click()
  await page.getByRole('tab', { name: '回填', exact: true }).click()
  const panel = page.locator('.memory-backfill-panel')
  await panel.getByRole('button', { name: '预览', exact: true }).click()
  const start = panel.getByRole('button', { name: '开始', exact: true })
  await expect(start).toBeEnabled()
  await notifyActivity(app)
  await expect.poll(() => app.evaluate(() => globalThis.feedbackStatusReplies.length)).toBe(1)
  await expect(start).toBeEnabled()
  await start.click()
  await expect(panel.getByRole('alert')).toContainText('Synthetic consent changed')
  // A status begun before the user's operation cannot restore an older run.
  await app.evaluate(() => globalThis.feedbackStatusReplies[0]({ id: 'stale', state: 'running', queued: 8, skipped: 0 }))
  await renderFrame(page)
  await expect(panel.getByRole('status')).toHaveCount(0)
  await notifyActivity(app)
  await expect.poll(() => app.evaluate(() => globalThis.feedbackStatusReplies.length)).toBe(2)
  await app.evaluate(() => globalThis.feedbackStatusReplies[1]({ id: 'idle', state: 'idle', queued: 0, skipped: 0 }))
  await renderFrame(page)
  await expect(panel.getByRole('alert')).toContainText('Synthetic consent changed')
  await panel.getByRole('button', { name: '预览', exact: true }).click()
  await expect(panel.getByRole('alert')).toHaveCount(0)
  await expect(start).toBeEnabled()
  expect(knowex.errors).toEqual([])
})

test('activity notifications retain retry errors until a deliberate retry or refresh', async ({ knowex }) => {
  const { app, page } = knowex
  await finishOnboarding(page)
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('memory:activity-list'); ipcMain.removeHandler('memory:activity-retry')
    globalThis.feedbackActivityReads = 0
    ipcMain.handle('memory:activity-list', () => {
      globalThis.feedbackActivityReads++
      return [{ id: 'job', kind: 'extraction', reasonCode: 'Synthetic failed task', createdAt: new Date().toISOString(), metadata: { state: 'failed', attempts: 1 } }]
    })
    ipcMain.handle('memory:activity-retry', () => { throw new Error('Synthetic retry unavailable') })
  })
  await page.getByRole('button', { name: '记忆', exact: true }).click()
  await page.getByRole('tab', { name: '活动', exact: true }).click()
  const panel = page.locator('.memory-panel')
  await panel.getByRole('button', { name: '重试', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('Synthetic retry unavailable')
  const count = await app.evaluate(() => globalThis.feedbackActivityReads)
  await notifyActivity(app)
  await expect.poll(() => app.evaluate(() => globalThis.feedbackActivityReads)).toBeGreaterThan(count)
  await renderFrame(page)
  await expect(panel.getByRole('alert')).toContainText('Synthetic retry unavailable')
  await panel.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(panel.getByRole('alert')).toHaveCount(0)
  expect(knowex.errors).toEqual([])
})
