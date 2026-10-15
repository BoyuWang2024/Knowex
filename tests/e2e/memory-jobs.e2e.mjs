/** Real isolated Memory queue, IPC and HTTP provider. Provider output is a
 * deterministic fixture; no personal content or cloud account is used. */
import { createServer } from 'node:http'
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'
import { textContrasts } from './visual-checks.mjs'

const claim = 'Synthetic memory: keep the sample temperature at twenty degrees.'

async function setupJobs(knowex) {
  const { app, page, workspace, root } = knowex
  await finishOnboarding(page); await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  const file = join(root, 'memory-jobs.pdf'); await writeSamplePdf(file); await choosePath(app, file)
  await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  const control = { requests: [], respond: (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ choices: [{ message: { content: 'invalid extraction JSON' } }] }))
  } }
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const parsed = JSON.parse(body); control.requests.push(parsed); control.respond(parsed, response)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  await page.evaluate(async port => {
    await window.knowex.ai.saveConnection({ id: 'memory-fixture', name: '记忆测试 API', provider: 'custom', transport: 'openai-chat-completions', model: 'memory-fixture', baseUrl: `http://127.0.0.1:${port}/v1`, endpointMode: 'base-url', apiKey: 'fixture-only', capabilities: { text: true, vision: false, streaming: false } })
  }, server.address().port)
  return { ...control, control, close: () => { server.closeAllConnections(); server.close() } }
}

async function configureExtraction(page, paused = false) {
  await page.evaluate(async paused => {
    const current = await window.knowex.memory.getSettings()
    await window.knowex.memory.saveSettings({ ...current, enabled: true, extractionConnectionId: 'memory-fixture', backgroundExtraction: { enabled: true, paused, annotations: true, savedConversations: false, zoteroImports: false } })
  }, paused)
}

async function createNote(page, text = claim) {
  return await page.evaluate(async text => {
    const [document] = await window.knowex.document.list()
    const region = await window.knowex.region.createMarkup({ documentId: document.id, kind: 'highlight', pageOrSlide: 1, rect: { x: .08, y: .05, width: .7, height: .05 }, zoomAtCapture: 1, color: 'yellow' })
    return await window.knowex.region.update({ regionId: region.note.id, title: '', annotation: text, tags: [], conversation: [] })
  }, text)
}

function replyWithFact(_request, response) {
  response.writeHead(200, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ candidates: [{ claim, kind: 'fact', evidenceQuote: claim, confidence: .9, entitySlugs: [] }] }) } }] }))
}

test('manual retry renews exhausted attempts, honors pause and preserves facts when activity is cleared', async ({ knowex }, testInfo) => {
  const { page, app } = knowex
  const api = await setupJobs(knowex)
  try {
    await configureExtraction(page); await createNote(page)
    const activity = () => page.evaluate(() => window.knowex.memory.listActivity())
    await expect.poll(async () => (await activity())[0]?.metadata.state).toBe('dead')
    expect(api.requests).toHaveLength(3)
    await configureExtraction(page, true)
    await page.getByRole('button', { name: '记忆', exact: true }).click()
    await page.getByRole('tab', { name: '活动', exact: true }).click()
    const row = page.locator('.memory-activity-row')
    await expect(row).toContainText('尝试次数: 3')
    await row.getByRole('button', { name: '重试', exact: true }).click()
    await expect(row).toContainText('排队中'); await expect(row).toContainText('尝试次数: 0')
    await expect(row.getByRole('button', { name: '重试', exact: true })).toBeDisabled()
    expect(api.requests).toHaveLength(3)
    api.control.respond = replyWithFact
    await configureExtraction(page)
    await expect.poll(async () => (await activity())[0]?.metadata.state).toBe('succeeded')
    expect(api.requests).toHaveLength(4)
    await page.locator('.memory-panel').getByRole('button', { name: '刷新', exact: true }).click()
    await expect(row).toContainText('已成功'); await expect(row).toContainText('尝试次数: 1')
    await expect(row.getByRole('button', { name: '重试', exact: true })).toBeDisabled()
    const facts = await page.evaluate(() => window.knowex.memory.recall({ query: 'temperature' }))
    expect(facts.items).toHaveLength(1)
    await page.keyboard.press('Escape')
    await page.evaluate(async () => {
      const preferences = await window.knowex.preferences.get()
      await window.knowex.preferences.save({ ...preferences, appearance: { ...preferences.appearance, theme: 'dark' } })
      await window.knowex.language.set('en-US')
    })
    await page.reload(); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
    await page.getByRole('button', { name: 'Memory', exact: true }).click()
    await page.getByRole('tab', { name: 'Activity', exact: true }).click()
    for (const sample of await textContrasts(page.locator('.memory-center'), '.memory-panel p, .memory-activity-row strong, .memory-activity-row span, .memory-inline-actions button')) expect(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
    await page.screenshot({ path: testInfo.outputPath('memory-activity-dark.png') })
    await page.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(page.locator('.memory-activity-row')).toHaveCount(0)
    expect((await page.evaluate(() => window.knowex.memory.recall({ query: 'temperature' }))).items).toHaveLength(1)
    expect(knowex.errors).toEqual([])
  } finally { api.close() }
})
