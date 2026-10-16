/** Offline settings regressions use real IPC/config storage. A known executable
 * fixture is saved as a path only; no CLI or external provider is invoked. */
import { test, expect, finishOnboarding } from './fixtures.mjs'

test('Memory save receipts preserve settings edited while the request was pending', async ({ knowex }) => {
  const { app, page } = knowex
  await finishOnboarding(page)
  const settings = await page.evaluate(() => window.knowex.memory.getSettings())
  // Controlled receipts exercise form ownership; the existing tests below cover
  // real configuration storage and deleted-provider reconciliation separately.
  await app.evaluate(({ ipcMain }, initial) => {
    globalThis.memorySettingsFixture = initial
    ipcMain.removeHandler('memory:get-settings'); ipcMain.removeHandler('memory:save-settings')
    ipcMain.handle('memory:get-settings', () => globalThis.memorySettingsFixture)
    ipcMain.handle('memory:save-settings', (_event, input) => new Promise(resolve => {
      globalThis.finishMemorySettingsSave = () => { globalThis.memorySettingsFixture = input; resolve(input) }
    }))
  }, settings)
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '记忆' }) }).click()
  const panel = page.locator('.memory-settings-panel')
  await panel.getByLabel('启用本地 Markdown 记忆', { exact: true }).check()
  await panel.getByRole('button', { name: '保存记忆设置', exact: true }).click()
  await expect(panel.getByRole('button', { name: '正在保存...', exact: true })).toBeDisabled()
  await panel.getByLabel('在 AI 请求中使用召回的记忆', { exact: true }).check()
  await panel.getByLabel('已保存批注', { exact: true }).check()
  await app.evaluate(() => globalThis.finishMemorySettingsSave())
  await expect(panel.getByRole('button', { name: '保存记忆设置', exact: true })).toBeEnabled()
  await expect(panel.getByLabel('在 AI 请求中使用召回的记忆', { exact: true })).toBeChecked()
  await expect(panel.getByLabel('已保存批注', { exact: true })).toBeChecked()
  await expect(panel.getByRole('status')).toHaveCount(0)
  expect((await page.evaluate(() => window.knowex.memory.getSettings())).injectIntoAI).toBe(false)
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await panel.getByRole('button', { name: 'Save Memory Settings', exact: true }).focus(); await page.keyboard.press('Enter')
  await expect(panel.getByRole('button', { name: 'Saving...', exact: true })).toBeDisabled()
  await app.evaluate(() => globalThis.finishMemorySettingsSave())
  await expect(panel.getByRole('status')).toHaveText('Saved locally')
  expect((await page.evaluate(() => window.knowex.memory.getSettings())).injectIntoAI).toBe(true)
  expect(knowex.errors).toEqual([])
})

test('deleting the extraction connection refreshes Memory while retaining unsaved source choices', async ({ knowex }, testInfo) => {
  const { page } = knowex
  await finishOnboarding(page)
  await page.evaluate(async () => {
    await window.knowex.ai.saveConnection({ id: 'extraction-fixture', name: '提取服务测试', provider: 'custom', transport: 'openai-chat-completions', baseUrl: 'https://example.com/v1', model: 'fixture', apiKey: 'synthetic-key' })
    const settings = await window.knowex.memory.getSettings()
    await window.knowex.memory.saveSettings({ ...settings, enabled: true, extractionConnectionId: 'extraction-fixture', backgroundExtraction: { ...settings.backgroundExtraction, enabled: true, paused: false, annotations: true, savedConversations: true } })
  })
  await page.reload() // Hydrate the initial app state from this fixture's saved config.
  await page.getByTitle('设置', { exact: true }).click()
  const dialog = page.locator('.settings-dialog')
  const memoryNav = dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '记忆' }) })
  await memoryNav.click()
  const panel = page.locator('.memory-settings-panel')
  await expect(panel.getByRole('combobox', { name: '提取服务', exact: true })).toHaveValue('extraction-fixture')
  await panel.getByLabel('已完成聊天', { exact: true }).uncheck()
  await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  await dialog.locator('.ai-connection-card').filter({ hasText: '提取服务测试' }).getByRole('button', { name: '删除', exact: true }).click()
  await page.locator('.ai-nested-backdrop .delete-confirm').click()
  await expect(dialog.locator('.ai-connection-card').filter({ hasText: '提取服务测试' })).toHaveCount(0)
  await memoryNav.click()
  await expect(panel.getByRole('combobox', { name: '提取服务', exact: true })).toHaveValue('')
  await expect(panel.getByRole('button', { name: '继续提取', exact: true })).toBeVisible()
  await expect(panel.getByLabel('已完成聊天', { exact: true })).not.toBeChecked()
  const saved = await page.evaluate(() => window.knowex.memory.getSettings())
  expect(saved.backgroundExtraction).toMatchObject({ paused: true, annotations: true, savedConversations: true })
  expect(saved.extractionConnectionId).toBeUndefined()
  await page.screenshot({ path: testInfo.outputPath('removed-extraction-provider.png') })
  expect(knowex.errors).toEqual([])
})

test('Memory can be disabled from settings after its extraction connection is removed', async ({ knowex }) => {
  const { page } = knowex
  await finishOnboarding(page)
  await page.evaluate(async () => {
    const settings = await window.knowex.memory.getSettings()
    await window.knowex.memory.saveSettings({ ...settings, enabled: true, extractionConnectionId: 'removed', backgroundExtraction: { ...settings.backgroundExtraction, enabled: true, paused: true, annotations: true } })
  })
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '记忆' }) }).click()
  const panel = page.locator('.memory-settings-panel')
  await expect(panel.getByLabel('启用本地 Markdown 记忆', { exact: true })).toBeChecked()
  await panel.getByLabel('启用本地 Markdown 记忆', { exact: true }).uncheck()
  await panel.getByRole('button', { name: '保存记忆设置', exact: true }).click()
  await expect(panel.getByRole('status')).toHaveText('已保存到本机')
  const saved = await page.evaluate(() => window.knowex.memory.getSettings())
  expect(saved.enabled).toBe(false)
  expect(saved.backgroundExtraction.annotations).toBe(true)
  expect(saved.extractionConnectionId).toBe('removed')
})

test('local tool discovery does not block cloud connection editing', async ({ knowex }) => {
  const { app, page } = knowex
  await finishOnboarding(page)
  // Hold only optional discovery. Settings rendering and configuration IPC stay real.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('ai:detect-local-tools')
    globalThis.knowexHeldDiscovery = new Promise(() => {})
    ipcMain.handle('ai:detect-local-tools', () => {
      globalThis.knowexDiscoveryStarted = true
      return globalThis.knowexHeldDiscovery
    })
  })
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  await expect.poll(() => app.evaluate(() => globalThis.knowexDiscoveryStarted)).toBe(true)
  await expect(page.getByRole('button', { name: '添加连接', exact: true })).toBeEnabled({ timeout: 2_000 })
})

test('AI, Exa and Memory drafts survive category changes without being saved', async ({ knowex }, testInfo) => {
  const { page } = knowex
  await finishOnboarding(page)
  await page.getByTitle('设置', { exact: true }).click()
  const dialog = page.locator('.settings-dialog')
  const category = async name => dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: name }) }).click()
  await category('AI 连接')
  await dialog.getByRole('button', { name: '添加连接', exact: true }).click()
  await dialog.getByLabel('连接名称', { exact: true }).fill('尚未保存的连接')
  await dialog.getByLabel('API Key', { exact: true }).fill('synthetic-unsaved-ai-key')
  await category('Exa 搜索')
  await dialog.getByLabel('Exa API Key', { exact: true }).fill('synthetic-unsaved-exa-key')
  await category('记忆')
  await dialog.locator('.memory-settings-panel input[type=checkbox]').first().check()
  await category('AI 连接')
  await expect(dialog.getByLabel('连接名称', { exact: true })).toHaveValue('尚未保存的连接', { timeout: 2_000 })
  await expect(dialog.getByLabel('API Key', { exact: true })).toHaveValue('synthetic-unsaved-ai-key')
  await category('Exa 搜索')
  await expect(dialog.getByLabel('Exa API Key', { exact: true })).toHaveValue('synthetic-unsaved-exa-key')
  await category('记忆')
  await expect(dialog.locator('.memory-settings-panel input[type=checkbox]').first()).toBeChecked()
  expect(await page.evaluate(async () => (await window.knowex.memory.getSettings()).enabled)).toBe(false)
  expect(await page.evaluate(async () => (await window.knowex.exa.getSettings()).configured)).toBe(false)
  expect(await page.evaluate(async () => (await window.knowex.ai.getSettings()).connections.some(item => item.name === '尚未保存的连接'))).toBe(false)
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('[hidden]'))).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('settings-draft-retained.png') })
})

test('local CLI settings save and reopen through the strict IPC contract', async ({ knowex }) => {
  const { app, page, errors } = knowex
  await finishOnboarding(page)
  const executable = await app.evaluate(() => process.execPath)
  await page.getByTitle('设置', { exact: true }).click()
  const dialog = page.locator('.settings-dialog')
  await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  await dialog.getByRole('button', { name: '添加连接', exact: true }).click()
  await dialog.getByRole('combobox', { name: '厂商', exact: true }).selectOption('codex')
  await dialog.getByLabel('连接名称', { exact: true }).fill('本地测试配置')
  await expect(dialog.getByLabel('连接名称', { exact: true })).toHaveValue('本地测试配置')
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
