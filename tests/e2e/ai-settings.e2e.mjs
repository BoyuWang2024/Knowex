/** Offline settings regressions use real IPC/config storage. A known executable
 * fixture is saved as a path only; no CLI or external provider is invoked. */
import { test, expect, finishOnboarding } from './fixtures.mjs'

test('local CLI settings save and reopen through the strict IPC contract', async ({ knowex }) => {
  const { app, page, errors } = knowex
  const executable = await app.evaluate(() => process.execPath)
  await finishOnboarding(page)
  await page.getByTitle('设置', { exact: true }).click()
  const dialog = page.locator('.settings-dialog')
  await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  await dialog.getByRole('button', { name: '添加连接', exact: true }).click()
  await dialog.getByRole('combobox', { name: '厂商', exact: true }).selectOption('codex')
  await dialog.getByLabel('连接名称', { exact: true }).fill('本地测试配置')
  await dialog.getByLabel('可执行文件路径', { exact: true }).fill(executable)
  await dialog.getByRole('button', { name: '保存连接', exact: true }).click()
  await expect(dialog.locator('.ai-connection-card').filter({ hasText: '本地测试配置' })).toBeVisible()
  await dialog.locator('.ai-connection-card').filter({ hasText: '本地测试配置' }).getByRole('button', { name: '设为当前', exact: true }).click()
  await expect(dialog.locator('.ai-connection-card.active')).toContainText('本地测试配置')
  await page.keyboard.press('Escape')
  await page.getByTitle('设置', { exact: true }).click()
  await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  const saved = await page.evaluate(() => window.knowex.ai.getSettings())
  expect(saved.connections.find(item => item.name === '本地测试配置')).toMatchObject({ name: '本地测试配置', executablePath: executable, provider: 'codex', transport: 'codex-cli', active: true })
  expect(errors).toEqual([])
})
