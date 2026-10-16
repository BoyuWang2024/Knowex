/** Real renderer/IPC/HTTP checks for task-local model and effort selections.
 * A loopback server records protocol fields; no external model is contacted. */
import { createServer } from 'node:http'
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'
import { textContrasts } from './visual-checks.mjs'

test('note AI controls send selected models and effort without rewriting connection defaults', async ({ knowex }, testInfo) => {
  const { app, page, root, workspace, errors } = knowex
  const requests = []
  const server = createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk
    const body = JSON.parse(text); requests.push(body)
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ choices: [{ message: { content: '["Inference fixture"]' } }] }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    await finishOnboarding(page)
    await page.evaluate(async port => {
      await window.knowex.ai.saveConnection({ id: 'inference', name: '参数测试', provider: 'custom', transport: 'openai-chat-completions', baseUrl: `http://127.0.0.1:${port}/v1`, endpointMode: 'base-url', model: 'saved-model', reasoningEffort: 'low', apiKey: 'synthetic-only' })
      await window.knowex.ai.setActiveConnection('inference')
      const preferences = await window.knowex.preferences.get()
      await window.knowex.preferences.save({ ...preferences, zoteroAutoSync: false })
    }, server.address().port)
    await page.reload()
    await choosePath(app, workspace)
    await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
    const file = join(root, 'inference.pdf'); await writeSamplePdf(file); await choosePath(app, file)
    await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
    await expect(page.locator('.textLayer')).toContainText('Knowex test document')
    await page.evaluate(async () => {
      const [document] = await window.knowex.document.list()
      await window.knowex.region.createMarkup({ documentId: document.id, kind: 'highlight', pageOrSlide: 1, rect: { x: .1, y: .05, width: .7, height: .05 }, zoomAtCapture: 1, color: 'yellow', selectedText: 'Synthetic source for translation and model checks.' })
    })
    await page.locator('.document-item').filter({ hasText: 'inference' }).click()
    await page.locator('.workspace-tabs').getByRole('button', { name: '笔记', exact: true }).click()
    await page.locator('.saved-region-card').click()
    const controls = page.locator('.region-editor > .ai-model-controls')
    await controls.getByLabel('模型', { exact: true }).fill('task-model')
    await controls.getByRole('combobox', { name: '推理强度', exact: true }).selectOption('high')
    await page.getByRole('button', { name: /AI.*标签/ }).click()
    await expect.poll(() => requests.length).toBe(1)
    expect(requests[0]).toMatchObject({ model: 'task-model', reasoning_effort: 'high' })
    await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
    await controls.getByLabel('模型', { exact: true }).fill('translation-model')
    await controls.getByRole('combobox', { name: '推理强度', exact: true }).selectOption('medium')
    await page.locator('.chat-input textarea').fill('翻译当前原文。')
    await page.locator('.chat-input textarea').press('Control+Enter')
    await expect(page.locator('article.chat-message.assistant')).toContainText('Inference fixture')
    expect(requests[1]).toMatchObject({ model: 'translation-model', reasoning_effort: 'medium' })
    const saved = (await page.evaluate(() => window.knowex.ai.getSettings())).connections.find(item => item.id === 'inference')
    expect(saved).toMatchObject({ model: 'saved-model', reasoningEffort: 'low', hasSecret: true })
    await page.evaluate(() => window.knowex.language.set('en-US'))
    await controls.getByRole('combobox', { name: 'Reasoning effort', exact: true }).focus()
    await page.keyboard.press('Home'); await page.keyboard.press('Enter')
    await expect(controls.getByRole('combobox', { name: 'Reasoning effort', exact: true })).toHaveValue('default')
    await page.screenshot({ path: testInfo.outputPath('note-ai-options-en.png') })
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
    await page.evaluate(async () => { const p = await window.knowex.preferences.get(); await window.knowex.preferences.save({ ...p, appearance: { ...p.appearance, theme: 'dark' } }) })
    await page.reload()
    const darkControls = page.locator('.region-editor > .ai-model-controls')
    await expect(darkControls).toBeVisible()
    await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))))
    for (const sample of await textContrasts(darkControls, 'legend, input, select, .field > span')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
    const modelBox = await darkControls.getByLabel('Model', { exact: true }).boundingBox()
    const effortBox = await darkControls.getByRole('combobox', { name: 'Reasoning effort', exact: true }).boundingBox()
    expect(modelBox.width).toBeGreaterThan(180)
    expect(effortBox.y).toBeGreaterThanOrEqual(modelBox.y + modelBox.height)
    await page.screenshot({ path: testInfo.outputPath('note-ai-options-dark-980.png') })
    expect(errors).toEqual([])
  } finally { server.closeAllConnections(); server.close() }
})

test('connection effort and independent Memory model settings survive save and reopen', async ({ knowex }) => {
  const { page, errors } = knowex
  await finishOnboarding(page)
  await page.evaluate(async () => {
    await window.knowex.ai.saveConnection({ id: 'inference-settings', name: '参数持久化测试', provider: 'custom', transport: 'openai-chat-completions', baseUrl: 'https://example.com/v1', model: 'original', apiKey: 'synthetic-only' })
    const p = await window.knowex.preferences.get(); await window.knowex.preferences.save({ ...p, zoteroAutoSync: false })
  })
  await page.reload()
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  await page.locator('.ai-connection-card').filter({ hasText: '参数持久化测试' }).getByRole('button', { name: '编辑', exact: true }).click()
  const editor = page.locator('.ai-editor')
  await editor.getByLabel('模型', { exact: true }).fill('saved-model')
  await editor.getByRole('combobox', { name: '推理强度', exact: true }).selectOption('high')
  await editor.getByRole('button', { name: '保存连接', exact: true }).click()
  await expect(page.locator('.ai-connection-card').filter({ hasText: '参数持久化测试' })).toContainText('high')
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '记忆' }) }).click()
  const panel = page.locator('.memory-settings-panel')
  await panel.getByLabel('启用本地 Markdown 记忆', { exact: true }).check()
  await panel.locator('.settings-control select').selectOption('inference-settings')
  await panel.locator('.ai-model-controls').getByLabel('模型', { exact: true }).fill('memory-only-model')
  await panel.getByRole('combobox', { name: '推理强度', exact: true }).selectOption('medium')
  await panel.getByRole('button', { name: '保存记忆设置', exact: true }).click()
  await expect(panel.getByRole('status')).toHaveText('已保存到本机')
  await page.reload()
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '记忆' }) }).click()
  await expect(panel.locator('.ai-model-controls').getByLabel('模型', { exact: true })).toHaveValue('memory-only-model')
  await expect(panel.getByRole('combobox', { name: '推理强度', exact: true })).toHaveValue('medium')
  const saved = (await page.evaluate(() => window.knowex.ai.getSettings())).connections.find(item => item.id === 'inference-settings')
  expect(saved).toMatchObject({ model: 'saved-model', reasoningEffort: 'high', hasSecret: true })
  // Changing provider discards the previous provider's task overrides.
  await panel.locator('.settings-control select').selectOption('')
  await panel.locator('.settings-control select').selectOption('inference-settings')
  await expect(panel.locator('.ai-model-controls').getByLabel('模型', { exact: true })).toHaveValue('saved-model')
  await expect(panel.getByRole('combobox', { name: '推理强度', exact: true })).toHaveValue('high')
  expect(errors).toEqual([])
})
