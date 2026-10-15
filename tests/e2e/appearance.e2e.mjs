/** Theme regression using actual rendered text/background colors and persisted
 * preferences. Screenshots supplement contrast checks across settings panes. */
import { test, expect, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

test('dark settings keep existing controls and status text readable', async ({ knowex }, testInfo) => {
  const { app, page, errors } = knowex
  await finishOnboarding(page)
  await page.getByTitle('设置', { exact: true }).click()
  const nav = name => page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: name }) })
  await nav('外观').click()
  await page.getByRole('combobox', { name: '界面主题', exact: true }).selectOption('dark')
  await page.locator('.settings-pane-actions .primary').click()
  await expect(page.locator('.settings-saved')).toBeVisible()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  for (const category of ['通用', 'AI 连接', 'Exa 搜索', '记忆', 'Zotero', '帮助']) {
    await nav(category).click()
    if (category === '帮助') await expect(page.locator('.markdown-preview')).toBeVisible()
    const samples = await textContrasts(page.locator('.settings-content'), '.ai-empty-state strong, .ai-group-empty, .settings-receipt strong, .settings-receipt small, .exa-settings-status, .markdown-preview p, .checkbox-field, .settings-help, .memory-source-toggles')
    for (const sample of samples) expect.soft(sample.ratio, `${category}: ${sample.label}`).toBeGreaterThanOrEqual(4.5)
    await page.screenshot({ path: testInfo.outputPath(`dark-${category}.png`) })
  }
  expect((await page.evaluate(() => window.knowex.preferences.get())).appearance.theme).toBe('dark')
  expect(errors).toEqual([])
})
