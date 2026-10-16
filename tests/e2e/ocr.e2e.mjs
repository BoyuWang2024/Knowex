/** Real UI/IPC/HTTP persistence tests with a loopback provider. Responses are
 * deterministic protocol fixtures, not a claim of a cloud model's OCR accuracy. */
import { createServer } from 'node:http'
import { readFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { makeLocalVideo, openVideoWorkspace } from './video-fixture.mjs'
import { writeSamplePdf } from './sample-document.mjs'
import { textContrasts } from './visual-checks.mjs'

async function provider(page) {
  const requests = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const parsed = JSON.parse(body); requests.push(parsed)
    const ocr = parsed.model.startsWith('ocr-')
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ choices: [{ message: { content: ocr ? 'KNOWEX 42\nE = mc²' : '这是根据截帧与 OCR 依据生成的测试回答。' } }] }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await page.evaluate(async port => {
    for (const [id, name, model] of [['chat-fixture', '问答测试 API', 'chat-fixture'], ['ocr-fixture', 'OCR 测试 API', 'ocr-fixture']]) await window.knowex.ai.saveConnection({ id, name, model, provider: 'custom', transport: 'openai-chat-completions', baseUrl: `http://127.0.0.1:${port}/v1`, endpointMode: 'base-url', apiKey: 'fixture-key-only', capabilities: { text: true, vision: true, streaming: false } })
    await window.knowex.ai.setActiveConnection('chat-fixture')
  }, port)
  return { requests, close: () => { server.closeAllConnections(); server.close() } }
}

async function recognize(page, revisedText) {
  await page.locator('.image-ocr-panel summary').click()
  await page.getByRole('combobox', { name: '识别服务' }).selectOption('ocr-fixture')
  await page.locator('.image-ocr-panel .ai-model-controls').getByLabel('模型', { exact: true }).fill('ocr-selected')
  await page.locator('.image-ocr-panel .ai-model-controls').getByRole('combobox', { name: '推理强度', exact: true }).selectOption('high')
  await page.getByRole('button', { name: '识别文字', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '识别结果', exact: true })).toHaveValue('KNOWEX 42\nE = mc²')
  await page.getByRole('textbox', { name: '识别结果', exact: true }).fill(revisedText)
}

test('video frame OCR, edited context and AI answer persist together as a note', async ({ knowex }, testInfo) => {
  const { page, app, root, workspace } = knowex
  await openVideoWorkspace(knowex)
  const api = await provider(page)
  try {
    await page.reload(); await page.getByRole('tab', { name: '视频', exact: true }).click()
    const file = join(root, 'ocr-video.webm'); await makeLocalVideo(page, file); await choosePath(app, file)
    await page.getByRole('button', { name: '打开本地视频', exact: true }).click()
    await expect(page.locator('.video-stage')).toHaveAttribute('data-player-status', 'ready')
    await page.getByRole('spinbutton', { name: '时间点（秒）' }).fill('1'); await page.getByRole('button', { name: '保存时间点', exact: true }).click()
    await page.getByRole('button', { name: '截取画面', exact: true }).click()
    await expect(page.locator('.video-capture-preview img')).toBeVisible()
    await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
    await page.getByRole('button', { name: '识别画面文字', exact: true }).click()
    await recognize(page, '已校对：KNOWEX 42\nE = mc²')
    await page.getByRole('button', { name: '用作提问依据', exact: true }).click()
    expect((await page.evaluate(() => window.knowex.ai.getSettings())).activeConnectionId).toBe('chat-fixture')
    await page.getByRole('spinbutton', { name: '时间点（秒）' }).fill('2'); await page.getByRole('button', { name: '保存时间点', exact: true }).click()
    await page.locator('.video-tabs').getByRole('button', { name: '对话', exact: true }).click()
    await page.locator('.video-chat-composer .ai-model-controls').getByLabel('模型', { exact: true }).fill('video-selected')
    await page.locator('.video-chat-composer .ai-model-controls').getByRole('combobox', { name: '推理强度', exact: true }).selectOption('medium')
    await page.getByPlaceholder('询问这个时刻...').fill('解释这一帧与公式。')
    await page.getByRole('button', { name: '发送', exact: true }).click()
    await expect(page.locator('.chat-message.assistant').last()).toContainText('测试回答')
    const [video] = await page.evaluate(() => window.knowex.video.list())
    const [item] = await page.evaluate(id => window.knowex.video.listKnowledge(id), video.videoId)
    expect(item.timestampSeconds).toBe(1); expect(item.ocrText).toContain('已校对：KNOWEX 42'); expect(item.imageAssetPath).toBeTruthy()
    await access(join(workspace, item.imageAssetPath))
    const note = await readFile(join(workspace, 'notes', 'videos', video.videoId + '.md'), 'utf8')
    expect(note).toContain('测试回答'); expect(note).toContain('已校对：KNOWEX 42'); expect(note).toContain('![Video evidence]')
    expect(api.requests).toHaveLength(2); expect(api.requests[0]).toMatchObject({ model: 'ocr-selected', reasoning_effort: 'high' }); expect(api.requests[1]).toMatchObject({ model: 'video-selected', reasoning_effort: 'medium' })
    expect(JSON.stringify(api.requests[1])).toContain('data:image/png;base64,'); expect(JSON.stringify(api.requests[1])).toContain('已校对：KNOWEX 42')
    await page.screenshot({ path: testInfo.outputPath('video-ocr-chat.png') })
    await page.reload(); await page.getByRole('tab', { name: '视频', exact: true }).click(); await page.locator('.video-recent-card').click()
    await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
    await expect(page.locator('.chat-message.assistant').last()).toContainText('测试回答')
    expect(api.requests).toHaveLength(2); expect(knowex.errors).toEqual([])
  } finally { api.close() }
})

test('document snapshot OCR appends reviewed text without replacing existing notes', async ({ knowex }, testInfo) => {
  const { page, app, root, workspace } = knowex
  await finishOnboarding(page); await choosePath(app, workspace); await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  const api = await provider(page)
  try {
    await page.reload()
    const file = join(root, 'ocr.pdf'); await writeSamplePdf(file); await choosePath(app, file)
    await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
    await expect(page.locator('.textLayer')).toContainText('Knowex test document')
    await page.locator('.capture-button').click(); const stage = await page.locator('.page-stage').first().boundingBox()
    await page.mouse.move(stage.x + stage.width * .2, stage.y + stage.height * .15); await page.mouse.down()
    await page.mouse.move(stage.x + stage.width * .8, stage.y + stage.height * .25, { steps: 5 }); await page.mouse.up()
    await page.locator('.capture-actions .primary').click()
    await page.locator('.workspace-tabs').getByRole('button', { name: '笔记', exact: true }).click()
    const note = page.locator('.annotation-tool-stack textarea').first()
    await note.fill('原有批注必须保留。')
    await recognize(page, '已校对的识别文字')
    await page.getByRole('button', { name: '追加到笔记', exact: true }).click()
    await expect(note).toHaveValue('原有批注必须保留。\n\n### OCR\n\n已校对的识别文字')
    await expect.poll(() => page.evaluate(async () => { const [document] = await window.knowex.document.list(); const [region] = await window.knowex.region.list(document.id); return region.note.annotation })).toContain('已校对的识别文字')
    expect(api.requests).toHaveLength(1); expect(api.requests[0]).toMatchObject({ model: 'ocr-selected', reasoning_effort: 'high' })
    await page.screenshot({ path: testInfo.outputPath('document-ocr-note.png') })
    await page.getByTitle('设置', { exact: true }).click()
    await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '外观' }) }).click()
    await page.getByRole('combobox', { name: '界面主题', exact: true }).selectOption('dark')
    await page.locator('.settings-pane-actions .primary').click(); await expect(page.locator('.settings-saved')).toBeVisible(); await page.keyboard.press('Escape')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
    await page.evaluate(() => window.knowex.language.set('en-US'))
    await page.locator('.image-ocr-panel').scrollIntoViewIfNeeded()
    await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))))
    await expect(page.getByRole('combobox', { name: 'Recognition connection' })).toHaveValue('ocr-fixture')
    const samples = await textContrasts(page.locator('.image-ocr-panel'), 'summary, select, textarea, .settings-help, .button:not(:disabled)')
    for (const sample of samples) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
    await page.screenshot({ path: testInfo.outputPath('document-ocr-dark-en-980.png') })
    const overflow = await page.locator('.research-surface').evaluate(root => ({ extra: root.scrollWidth - root.clientWidth, offenders: [...root.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > root.getBoundingClientRect().right + 2).slice(0, 12).map(e => ({ tag: e.tagName, class: e.className, width: e.getBoundingClientRect().width })) }))
    expect(overflow.extra, JSON.stringify(overflow.offenders)).toBeLessThanOrEqual(1)
    expect(knowex.errors).toEqual([])
  } finally { api.close() }
})
