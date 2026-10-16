/** Real settings form and persistence with delayed synthetic capability IPC.
 * No provider receives a key; receipts must belong to the current draft. */
import { test, expect, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

async function prepare({ app, page }) {
  await finishOnboarding(page)
  await page.evaluate(() => window.knowex.ai.saveConnection({ id: 'capability-fixture', name: 'Capability fixture', provider: 'custom', transport: 'openai-chat-completions', baseUrl: 'https://example.org/v1', model: 'model-a', modelDiscovery: 'openai-models', apiKey: 'synthetic-key', capabilities: { text: true, vision: true, streaming: false } }))
  // Direct IPC setup bypasses the form's state update; reload the saved profile
  // before testing user interactions, just as a fresh application would.
  await page.reload()
  await app.evaluate(({ ipcMain }) => {
    globalThis.capabilityImages = []
    globalThis.capabilityModels = []
    ipcMain.removeHandler('ai:verify-image-capability')
    ipcMain.removeHandler('ai:discover-models')
    ipcMain.handle('ai:verify-image-capability', (_, input) => new Promise(resolve => globalThis.capabilityImages.push(() => resolve({ text: { status: 'not-tested' }, image: { status: 'verified', model: input.model, checkedAt: new Date().toISOString() } }))))
    ipcMain.handle('ai:discover-models', () => new Promise(resolve => globalThis.capabilityModels.push(() => resolve({ success: true, source: 'compatible-api', models: [{ id: 'old-recommendation', displayName: 'Old model', provider: 'custom', transport: 'openai-chat-completions', recommended: true }], recommendedModelId: 'old-recommendation', message: 'Synthetic model list' }))))
  })
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  await page.locator('.ai-connection-card').filter({ hasText: 'Capability fixture' }).getByRole('button', { name: '编辑', exact: true }).click()
}

test('old image verification cannot label a changed model, while a matching receipt survives a name edit', async ({ knowex }) => {
  const { app, page } = knowex
  await prepare(knowex)
  const editor = page.locator('.ai-editor'), model = editor.locator('input[list="ai-detected-models"]')
  const verify = editor.getByRole('button', { name: '测试图片能力', exact: true })
  await verify.evaluate(button => { button.click(); button.click() })
  await expect.poll(() => app.evaluate(() => globalThis.capabilityImages.length)).toBe(1)
  await model.fill('model-b')
  await app.evaluate(() => globalThis.capabilityImages[0]())
  await expect(editor.locator('.ai-verification-panel')).toContainText('图片: 尚未测试')
  await expect(model).toHaveValue('model-b')
  await verify.click()
  await expect.poll(() => app.evaluate(() => globalThis.capabilityImages.length)).toBe(2)
  await editor.getByLabel('连接名称', { exact: true }).fill('Renamed capability fixture')
  await app.evaluate(() => globalThis.capabilityImages[1]())
  await expect(editor.locator('.ai-verification-panel')).toContainText('图片: 已验证')
  await editor.getByRole('button', { name: '保存连接', exact: true }).click()
  await expect(editor).toHaveCount(0)
  const saved = await page.evaluate(async () => (await window.knowex.ai.getSettings()).connections.find(item => item.id === 'capability-fixture'))
  expect(saved).toMatchObject({ name: 'Renamed capability fixture', model: 'model-b', verification: { image: { status: 'verified', model: 'model-b' } } })
  expect(knowex.errors).toEqual([])
})

test('a newly recommended model does not inherit another model image verification', async ({ knowex }) => {
  const { app, page } = knowex
  await prepare(knowex)
  const editor = page.locator('.ai-editor')
  await editor.getByRole('button', { name: '测试图片能力', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.capabilityImages.length)).toBe(1)
  await app.evaluate(() => globalThis.capabilityImages[0]())
  await expect(editor.locator('.ai-verification-panel')).toContainText('图片: 已验证')
  await editor.getByRole('button', { name: '检测可用模型', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.capabilityModels.length)).toBe(1)
  await app.evaluate(() => globalThis.capabilityModels[0]())
  // A catalog refresh must preserve the model already chosen by the user.
  await expect(editor.locator('input[list="ai-detected-models"]')).toHaveValue('model-a')
  await expect(editor.locator('.ai-verification-panel')).toContainText('图片: 已验证')
  await editor.locator('input[list="ai-detected-models"]').fill('old-recommendation')
  await expect(editor.locator('.ai-verification-panel')).toContainText('图片: 尚未测试')
  await editor.getByRole('button', { name: '保存连接', exact: true }).click()
  await expect(editor).toHaveCount(0)
  const saved = await page.evaluate(async () => (await window.knowex.ai.getSettings()).connections.find(item => item.id === 'capability-fixture'))
  expect(saved).toMatchObject({ model: 'old-recommendation', verification: { image: { status: 'not-tested' } } })
  expect(knowex.errors).toEqual([])
})

test('model discovery preserves newer key and model drafts and closing invalidates pending receipts', async ({ knowex }) => {
  const { app, page } = knowex
  await prepare(knowex)
  const editor = page.locator('.ai-editor'), model = editor.locator('input[list="ai-detected-models"]')
  await editor.getByRole('button', { name: '检测可用模型', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.capabilityModels.length)).toBe(1)
  await model.fill('manual-model')
  await editor.locator('input[type="password"]').fill('synthetic-new-key')
  await app.evaluate(() => globalThis.capabilityModels[0]())
  await expect(model).toHaveValue('manual-model')
  await expect(editor.locator('input[type="password"]')).toHaveValue('synthetic-new-key')
  await expect(editor.locator('.ai-discovery-message')).toHaveCount(0)
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await editor.getByRole('button', { name: 'Test image capability', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.capabilityImages.length)).toBe(1)
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(editor).toHaveCount(0)
  await app.evaluate(() => globalThis.capabilityImages[0]())
  await page.locator('.ai-connection-card').filter({ hasText: 'Capability fixture' }).getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(model).toHaveValue('model-a')
  await expect(editor.locator('.ai-verification-panel')).toContainText('Image: not tested')
  await expect(editor.locator('input[type="password"]')).toHaveValue('')
  expect(knowex.errors).toEqual([])
})

test('save and text-test waits lock the submitted draft and failures restore editing', async ({ knowex }, testInfo) => {
  const { app, page } = knowex
  await prepare(knowex)
  await app.evaluate(({ ipcMain }) => {
    globalThis.capabilitySaves = []
    globalThis.capabilityTests = []
    ipcMain.removeHandler('ai:save-connection'); ipcMain.removeHandler('ai:test-connection')
    ipcMain.handle('ai:save-connection', () => new Promise((_, reject) => globalThis.capabilitySaves.push(() => reject(new Error('Synthetic save failure')))))
    ipcMain.handle('ai:test-connection', () => new Promise((_, reject) => globalThis.capabilityTests.push(() => reject(new Error('Synthetic test failure')))))
  })
  const editor = page.locator('.ai-editor'), model = editor.locator('input[list="ai-detected-models"]')
  await model.fill('unsaved-model')
  await editor.locator('input[type="password"]').fill('synthetic-unsaved-key')
  await editor.getByRole('button', { name: '保存连接', exact: true }).evaluate(button => { button.click(); button.click() })
  await expect.poll(() => app.evaluate(() => globalThis.capabilitySaves.length)).toBe(1)
  await expect(editor).toHaveAttribute('aria-busy', 'true')
  await expect(model).toBeDisabled()
  await expect(editor.locator('input[type="password"]')).toBeDisabled()
  await expect(editor.getByRole('button', { name: '测试连接', exact: true })).toBeDisabled()
  await app.evaluate(() => globalThis.capabilitySaves[0]())
  await expect(model).toBeEnabled()
  await expect(model).toHaveValue('unsaved-model')
  await expect(editor.locator('input[type="password"]')).toHaveValue('synthetic-unsaved-key')
  await editor.getByRole('button', { name: '保存连接', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.capabilitySaves.length)).toBe(2)
  await app.evaluate(() => globalThis.capabilitySaves[1]())
  await expect(model).toBeEnabled()
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await editor.getByRole('button', { name: 'Test connection', exact: true }).evaluate(button => { button.click(); button.click() })
  await expect.poll(() => app.evaluate(() => globalThis.capabilityTests.length)).toBe(1)
  await expect(model).toBeDisabled()
  await app.evaluate(() => globalThis.capabilityTests[0]())
  await expect(model).toBeEnabled()
  await expect(model).toHaveValue('unsaved-model')
  expect((await page.evaluate(() => window.knowex.ai.getSettings())).connections.find(item => item.id === 'capability-fixture').model).toBe('model-a')
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'Appearance' }) }).click()
  await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption('dark')
  await page.locator('.settings-pane-actions .primary').click()
  await expect(page.locator('.settings-saved')).toBeVisible()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI connections' }) }).click()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ width: 980, height: 680 }))
  await expect(model).toHaveValue('unsaved-model')
  expect(await editor.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  for (const sample of await textContrasts(editor, 'h3, label span, p, button:not(:disabled)')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await editor.getByRole('button', { name: 'Save connection', exact: true }).focus()
  await expect(editor.getByRole('button', { name: 'Save connection', exact: true })).toBeFocused()
  await page.screenshot({ path: testInfo.outputPath('ai-editor-dark-minimum.png') })
  expect(knowex.errors).toEqual([])
})
