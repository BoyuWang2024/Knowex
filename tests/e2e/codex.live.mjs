/** Actual settings -> IPC -> CLI -> saved connection workflow. Only the test
 * profile is modified; the CLI itself manages the existing authenticated login. */
import { test, expect, finishOnboarding } from './fixtures.mjs'

test('Codex can be added, tested and reopened from the actual settings interface', async ({ knowex }, testInfo) => {
  const { page, errors } = knowex
  await finishOnboarding(page)
  await page.getByTitle('设置', { exact: true }).click()
  const dialog = page.locator('.settings-dialog')
  await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  const row = dialog.locator('.ai-local-tool-row').filter({ hasText: 'Codex CLI' })
  await expect(row.getByRole('button', { name: '添加', exact: true })).toBeEnabled({ timeout: 30_000 })
  await row.getByRole('button', { name: '添加', exact: true }).click()
  await dialog.getByLabel('连接名称', { exact: true }).fill('Codex 实测')
  await dialog.getByRole('button', { name: '测试连接', exact: true }).click()
  await expect(dialog.getByText('测试成功', { exact: false })).toBeVisible({ timeout: 60_000 })
  await dialog.getByRole('button', { name: '保存连接', exact: true }).click()
  await expect(dialog.locator('.ai-connection-card').filter({ hasText: 'Codex 实测' })).toBeVisible()
  const card = dialog.locator('.ai-connection-card').filter({ hasText: 'Codex 实测' })
  await card.getByRole('button', { name: '设为当前', exact: true }).click()
  await expect(card).toHaveClass(/active/)
  // Test after saving too, so the persisted diagnostic receipt is exercised.
  await card.getByRole('button', { name: '测试', exact: true }).click()
  await expect.poll(async () => page.evaluate(async () => (await window.knowex.ai.getSettings()).connections.find(item => item.name === 'Codex 实测')?.lastTest?.success), { timeout: 60_000 }).toBe(true)
  const saved = await page.evaluate(() => window.knowex.ai.getSettings())
  expect(saved.connections.find(item => item.name === 'Codex 实测')).toMatchObject({ name: 'Codex 实测', provider: 'codex', transport: 'codex-cli', configured: true, active: true, lastTest: { success: true } })
  await page.keyboard.press('Escape')
  await page.getByTitle('设置', { exact: true }).click()
  await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  await expect(dialog.locator('.ai-connection-card').filter({ hasText: 'Codex 实测' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('codex-saved.png') })
  expect(errors).toEqual([])
})
