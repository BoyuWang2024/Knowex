/** Theme regression using actual rendered text/background colors and persisted
 * preferences. Screenshots supplement contrast checks across settings panes. */
import { test, expect, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

test('contrast measurements normalize CSS Color 4 and transparent surfaces', async ({ knowex }) => {
  const { page } = knowex
  await finishOnboarding(page)
  await page.evaluate(() => {
    const element = document.createElement('div'); element.id = 'contrast-calibration'
    element.style.cssText = 'position:fixed;top:0;left:0;background:black;z-index:9999'
    element.innerHTML = '<span style="color:color(srgb 1 1 1)">white</span><span style="color:color(srgb 0 0 0)">black</span><span style="color:rgba(255,255,255,.5)">half</span>'
    document.body.append(element)
  })
  const values = await textContrasts(page.locator('#contrast-calibration'), 'span')
  expect(values[0].ratio).toBeCloseTo(21, 1)
  expect(values[1].ratio).toBe(1)
  expect(values[2].ratio).toBeGreaterThan(5)
  expect(values[2].ratio).toBeLessThan(6)
  await page.locator('#contrast-calibration').evaluate(node => node.remove())
})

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
