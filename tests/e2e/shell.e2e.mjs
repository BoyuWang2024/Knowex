/** Startup smoke test and visual baseline for the real Electron renderer. */
import { test, expect, finishOnboarding } from './fixtures.mjs'

test('fresh startup presents onboarding and a usable shell', async ({ knowex }, testInfo) => {
  const { page, errors } = knowex
  await expect(page.locator('.onboarding-dialog')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('onboarding.png') })
  await finishOnboarding(page)
  await expect(page.locator('.app-shell')).toBeVisible()
  expect(await page.evaluate(() => window.knowex.video.list())).toEqual([])
  await expect(page.locator('.toast.error')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('settings keep keyboard focus inside and Escape restores the opener', async ({ knowex }, testInfo) => {
  const { page } = knowex
  await finishOnboarding(page)
  const trigger = page.getByTitle('设置', { exact: true })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: '设置', exact: true })
  await expect(dialog).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('settings.png') })
  expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
  await dialog.getByRole('button', { name: '关闭', exact: true }).focus()
  await page.keyboard.press('Shift+Tab')
  expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test('settings categories remain reachable at the minimum desktop size', async ({ knowex }, testInfo) => {
  const { app, page, errors } = knowex
  await finishOnboarding(page)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  await page.getByTitle('设置', { exact: true }).click()
  const dialog = page.locator('.settings-dialog')
  for (const category of ['通用', '外观', 'AI 连接', 'Exa 搜索', '记忆', 'Zotero', '帮助']) {
    await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: category }) }).click()
    await expect(dialog.locator('.settings-pane-header h2:visible')).toHaveText(category)
    await page.screenshot({ path: testInfo.outputPath(`settings-${category}.png`) })
    const widths = await dialog.evaluate(element => ({ scroll: element.scrollWidth, client: element.clientWidth, right: element.getBoundingClientRect().right, viewport: innerWidth }))
    expect(widths.scroll).toBeLessThanOrEqual(widths.client + 1)
    expect(widths.right).toBeLessThanOrEqual(widths.viewport + 1)
  }
  expect(errors).toEqual([])
})
