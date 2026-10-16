/** Desktop catalog and research controls with synthetic IPC. Real persistence
 * remains enabled; no external AI request is sent by this offline suite. */
import { test, expect, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

async function prepare({ app, page }) {
  await finishOnboarding(page)
  const executablePath = await app.evaluate(() => process.execPath)
  await page.evaluate(async path => {
    const settings = await window.knowex.preferences.get(); await window.knowex.preferences.save({ ...settings, zoteroAutoSync: false })
    await window.knowex.ai.saveConnection({ id: 'local-parity', name: 'Local test', provider: 'codex', transport: 'codex-cli', executablePath: path, model: 'kept-model' })
    await window.knowex.ai.saveConnection({ id: 'api-parity', name: 'API test', provider: 'custom', transport: 'openai-responses', baseUrl: 'https://example.org/v1', model: 'api-model', apiKey: 'synthetic' })
  }, executablePath)
  await app.evaluate(({ ipcMain }) => {
    globalThis.parityRequests = []
    ipcMain.removeHandler('ai:discover-models')
    ipcMain.handle('ai:discover-models', () => ({ success: true, source: 'local-cli', message: 'Synthetic catalog', recommendedModelId: 'selected-model', models: [{ id: 'selected-model', displayName: 'Selected model', provider: 'codex', transport: 'codex-cli', recommended: true, reasoningEfforts: ['default', 'low', 'ultra'] }] }))
    ipcMain.removeHandler('research:search')
    ipcMain.handle('research:search', (_event, input) => {
      globalThis.parityRequests.push(input)
      if (input.query === 'pending query') return new Promise(resolve => { globalThis.parityResolve = resolve })
      return { query: 'synthetic graph query', originalQuery: input.query, provider: 'Crossref', retrievedAt: new Date().toISOString(), sources: [{ doi: '10.1234/fixture', title: 'Indexed fixture paper', url: 'https://doi.org/10.1234/fixture', authors: 'A. Author', publisher: 'Fixture', year: 2024, abstract: 'Indexed abstract fixture.' }] }
    })
    ipcMain.removeHandler('research:cancel'); ipcMain.handle('research:cancel', () => ({ cancelled: true }))
  })
  await page.reload()
}

test('CLI models are selectable and discovery preserves the saved model and unrelated settings', async ({ knowex }, testInfo) => {
  const { page } = knowex
  await prepare(knowex)
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  await page.locator('.ai-connection-card').filter({ hasText: 'Local test' }).getByRole('button', { name: '编辑', exact: true }).click()
  const editor = page.locator('.ai-editor')
  await editor.getByRole('button', { name: '检测可用模型', exact: true }).click()
  const picker = editor.getByRole('combobox', { name: '模型', exact: true })
  await expect(picker).toHaveValue('kept-model')
  await picker.selectOption('selected-model')
  const effort = editor.getByRole('combobox', { name: '推理强度', exact: true })
  await expect(effort.locator('option')).toHaveCount(3)
  await effort.selectOption('ultra')
  await editor.getByRole('button', { name: '保存连接', exact: true }).click()
  const connections = (await page.evaluate(() => window.knowex.ai.getSettings())).connections
  expect(connections.find(c => c.id === 'local-parity')).toMatchObject({ model: 'selected-model', reasoningEffort: 'ultra', hasSecret: false })
  expect(connections.find(c => c.id === 'api-parity')).toMatchObject({ model: 'api-model', hasSecret: true })
  await page.locator('.ai-connection-card').filter({ hasText: 'Local test' }).getByRole('button', { name: '编辑', exact: true }).click()
  await expect(picker).toHaveValue('selected-model')
  await expect(effort).toHaveValue('ultra')
  await page.screenshot({ path: testInfo.outputPath('cli-model-picker.png') })
  expect(knowex.errors).toEqual([])
})

test('research selects API or CLI, forwards model and effort, and discards cancelled results', async ({ knowex }, testInfo) => {
  const { app, page } = knowex
  await prepare(knowex)
  await page.locator('.workspace-tabs').getByRole('button', { name: '检索', exact: true }).click()
  await page.getByRole('combobox', { name: '检索方式', exact: true }).selectOption('ai')
  const panel = page.locator('.ai-research-panel')
  await panel.getByRole('combobox', { name: 'AI 连接', exact: true }).selectOption('local-parity')
  await expect(panel.getByRole('combobox', { name: '模型', exact: true }).locator('option[value="selected-model"]')).toHaveCount(1)
  await panel.getByRole('combobox', { name: '模型', exact: true }).selectOption('selected-model')
  await panel.getByRole('combobox', { name: '推理强度', exact: true }).selectOption('low')
  await panel.getByRole('textbox', { name: '文献检索问题', exact: true }).fill('graph materials')
  await panel.getByRole('button', { name: '检索文献', exact: true }).click()
  await expect(panel).toContainText('Indexed fixture paper')
  const first = await app.evaluate(() => globalThis.parityRequests[0])
  expect(first.inference).toEqual({ connectionId: 'local-parity', model: 'selected-model', reasoningEffort: 'low' })
  await panel.getByRole('combobox', { name: 'AI 连接', exact: true }).selectOption('api-parity')
  await panel.getByRole('button', { name: '检索文献', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.parityRequests.length)).toBe(2)
  expect((await app.evaluate(() => globalThis.parityRequests[1])).inference.connectionId).toBe('api-parity')
  await panel.getByRole('textbox', { name: '文献检索问题', exact: true }).fill('pending query')
  await panel.getByRole('button', { name: '检索文献', exact: true }).click()
  await expect(panel.getByRole('button', { name: '停止检索', exact: true })).toBeVisible()
  await panel.getByRole('button', { name: '停止检索', exact: true }).click()
  await app.evaluate(() => globalThis.parityResolve({ sources: [{ title: 'Stale answer' }] }))
  await expect(panel).not.toContainText('Stale answer')
  await page.evaluate(async () => { const p = await window.knowex.preferences.get(); await window.knowex.preferences.save({ ...p, appearance: { ...p.appearance, theme: 'dark' } }); await window.knowex.language.set('en-US') })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  await page.reload()
  await page.locator('.workspace-tabs').getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByRole('combobox', { name: 'Search method', exact: true }).selectOption('ai')
  await panel.getByRole('combobox', { name: 'Reasoning effort', exact: true }).focus()
  await page.keyboard.press('Home'); await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))))
  for (const sample of await textContrasts(panel, 'legend, textarea, select, .field > span, p, button')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('research-dark-english.png') })
  expect(knowex.errors).toEqual([])
})
