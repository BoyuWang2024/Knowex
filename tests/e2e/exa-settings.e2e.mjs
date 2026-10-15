/** Real settings UI/IPC with delayed synthetic Exa receipts; no provider call,
 * account credential or production profile is used. Store races have unit tests. */
import { test, expect, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

async function prepare({ app, page }, holdInitialRead = false) {
  await finishOnboarding(page)
  await app.evaluate(({ ipcMain }, hold) => {
    globalThis.exaFixture = { configured: true, updatedAt: '2026-10-16T00:00:00.000Z' }
    globalThis.exaReadHeld = hold
    for (const channel of ['exa:get-settings', 'exa:save-settings', 'exa:test-connection']) ipcMain.removeHandler(channel)
    ipcMain.handle('exa:get-settings', () => {
      if (globalThis.exaReadHeld) {
        globalThis.exaReadHeld = false
        return new Promise(resolve => { globalThis.finishExaInitialRead = () => resolve({ configured: false }) })
      }
      return globalThis.exaFixture
    })
    ipcMain.handle('exa:save-settings', (_, input) => new Promise(resolve => {
      globalThis.finishExaSave = () => {
        globalThis.exaFixture = { configured: !input.clearApiKey, updatedAt: new Date().toISOString() }
        resolve(globalThis.exaFixture)
      }
    }))
    ipcMain.handle('exa:test-connection', () => new Promise(resolve => {
      globalThis.finishExaTest = () => resolve({ success: true, message: 'Old synthetic test result', checkedAt: new Date().toISOString() })
    }))
  }, holdInitialRead)
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'Exa' }) }).click()
  await expect(page.locator('.exa-settings-panel')).toBeVisible()
}

test('Exa save and clear preserve newer drafts and offer the correct next action in both languages', async ({ knowex }, testInfo) => {
  const { page, app } = knowex
  await prepare(knowex)
  const panel = page.locator('.exa-settings-panel'), key = panel.locator('input[type="password"]')
  await key.fill('synthetic-submitted-key')
  await panel.getByRole('button', { name: '保存 Exa Key', exact: true }).click()
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.finishExaSave))).toBe(true)
  await key.fill('synthetic-newer-draft')
  await app.evaluate(() => globalThis.finishExaSave())
  await expect(key).toHaveValue('synthetic-newer-draft')
  await expect(panel.locator('.exa-test-result.success')).toHaveCount(0)
  await expect(panel.getByRole('button', { name: '测试连接', exact: true })).toBeDisabled()
  await expect(panel.getByRole('status')).toContainText('请先保存新 Key')
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await expect(panel.getByRole('status')).toContainText('Save the new key before testing it.')
  await panel.getByRole('button', { name: 'Save Exa Key', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('button', { name: 'Save Exa Key', exact: true })).toBeDisabled()
  await app.evaluate(() => globalThis.finishExaSave())
  await expect(key).toHaveValue('')
  await expect(panel.getByRole('button', { name: 'Test Connection', exact: true })).toBeEnabled()
  await key.fill('synthetic-retained-replacement')
  page.once('dialog', dialog => dialog.accept())
  await panel.getByRole('button', { name: 'Clear Key', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Clear Key', exact: true })).toBeDisabled()
  await app.evaluate(() => globalThis.finishExaSave())
  await expect(key).toHaveValue('synthetic-retained-replacement')
  await expect(panel).toContainText('Exa is not configured')
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'Appearance' }) }).click()
  await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption('dark')
  await page.locator('.settings-pane-actions .primary').click()
  await expect(page.locator('.settings-saved')).toBeVisible()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'Exa' }) }).click()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ width: 980, height: 680 }))
  await expect(panel).toBeVisible()
  await expect(key).toHaveValue('synthetic-retained-replacement')
  for (const sample of await textContrasts(panel, 'strong, small, p, button:not(:disabled)')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('exa-draft-dark-minimum.png') })
  expect(knowex.errors).toEqual([])
})

test('late initial reads and raw connection receipts cannot replace current Exa settings', async ({ knowex }) => {
  const { page, app } = knowex
  await prepare(knowex, true)
  const panel = page.locator('.exa-settings-panel'), key = panel.locator('input[type="password"]')
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.finishExaInitialRead))).toBe(true)
  await key.fill('synthetic-saved-key')
  await panel.getByRole('button', { name: '保存 Exa Key', exact: true }).click()
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.finishExaSave))).toBe(true)
  await app.evaluate(() => globalThis.finishExaSave())
  await expect(panel).toContainText('API Key 已安全保存')
  await app.evaluate(() => globalThis.finishExaInitialRead())
  await expect(panel).toContainText('API Key 已安全保存')
  await panel.getByRole('button', { name: '测试连接', exact: true }).click()
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.finishExaTest))).toBe(true)
  await app.evaluate(() => { globalThis.exaFixture = { configured: false }; globalThis.finishExaTest() })
  await expect(panel).toContainText('尚未配置 Exa')
  await expect(panel).not.toContainText('Old synthetic test result')
  await expect(panel.getByRole('button', { name: '测试连接', exact: true })).toBeDisabled()
  expect(knowex.errors).toEqual([])
})
