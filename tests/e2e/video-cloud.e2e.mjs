/** Real cloud-video IPC and HTTP aborts, using a local deterministic provider.
 * All clips, credentials and conversations are isolated synthetic fixtures;
 * wait for restored history before editing a reopened video's composer. */
import { createServer } from 'node:http'
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, choosePath } from './fixtures.mjs'
import { openVideoWorkspace, makeLocalVideo } from './video-fixture.mjs'
import { textContrasts } from './visual-checks.mjs'

test('cloud video Stop aborts the provider, preserves the question and allows a later answer in both languages', async ({ knowex }, testInfo) => {
  const { app, page, root } = knowex
  const state = { requests: 0, aborted: 0, answer: false }
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) { /* Consume the bounded synthetic body. */ }
    state.requests++
    response.on('close', () => { if (!response.writableEnded) state.aborted++ })
    if (state.answer) { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ choices: [{ message: { content: 'Synthetic saved video answer.' } }] })) }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    await openVideoWorkspace(knowex)
    await page.evaluate(async port => {
      await window.knowex.ai.saveConnection({ id: 'video-cloud-fixture', name: 'Video cloud fixture', provider: 'custom', transport: 'openai-chat-completions', model: 'fixture', baseUrl: `http://127.0.0.1:${port}/v1`, endpointMode: 'base-url', apiKey: 'fixture-only', capabilities: { text: true, vision: false, streaming: false } })
      await window.knowex.ai.setActiveConnection('video-cloud-fixture')
    }, server.address().port)
    const path = join(root, 'cloud-video.webm'); await makeLocalVideo(page, path); await choosePath(app, path)
    await page.getByRole('button', { name: '打开本地视频', exact: true }).click()
    await expect(page.locator('.video-recent-card.active')).toContainText('cloud-video.webm')
    await expect(page.getByRole('button', { name: '打开本地视频', exact: true })).toBeEnabled()
    await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
    const composer = page.locator('.video-context-panel .chat-input textarea')
    await composer.fill('Stop this synthetic request.'); await composer.press('Control+Enter')
    await expect.poll(() => state.requests).toBe(1)
    const chineseStop = page.getByRole('button', { name: '停止', exact: true })
    await expect(page.locator('.toast')).toBeVisible()
    const toastBox = await page.locator('.toast').boundingBox(), stopBox = await chineseStop.boundingBox()
    expect(toastBox.x + toastBox.width <= stopBox.x || toastBox.y + toastBox.height <= stopBox.y || toastBox.x >= stopBox.x + stopBox.width || toastBox.y >= stopBox.y + stopBox.height, 'notification must not cover Stop').toBe(true)
    await chineseStop.click({ timeout: 1000 })
    await expect(page.getByRole('button', { name: '停止', exact: true })).toHaveCount(0)
    await expect.poll(() => state.aborted).toBe(1)
    await expect(page.locator('article.chat-message.assistant')).toHaveCount(0)
    const firstVideo = (await page.evaluate(() => window.knowex.video.list()))[0]
    expect(firstVideo.conversation).toHaveLength(1)
    expect(await page.evaluate(id => window.knowex.video.listKnowledge(id), firstVideo.videoId)).toEqual([])
    state.answer = true
    await composer.fill('Save this next answer.'); await composer.press('Control+Enter')
    await expect(page.locator('article.chat-message.assistant .reading-answer')).toHaveText('Synthetic saved video answer.')
    expect(await page.evaluate(id => window.knowex.video.listKnowledge(id), firstVideo.videoId)).toHaveLength(1)
    await page.evaluate(async () => {
      const preferences = await window.knowex.preferences.get()
      await window.knowex.preferences.save({ ...preferences, appearance: { ...preferences.appearance, theme: 'dark' } })
      await window.knowex.language.set('en-US')
    })
    await page.reload(); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
    await page.getByRole('tab', { name: 'Video', exact: true }).click(); await page.locator('.video-recent-card').click()
    await page.locator('.workspace-tabs').getByRole('button', { name: 'Ask', exact: true }).click()
    // The recent-card click starts async loading. Restored history confirms the
    // panel has switched from no video before its video-change effect resets input.
    await expect(page.locator('article.chat-message')).toHaveCount(3)
    await expect(page.getByRole('button', { name: 'Open local video', exact: true })).toBeEnabled()
    state.answer = false
    await composer.fill('Stop with the keyboard.'); await composer.press('Control+Enter')
    await expect.poll(() => state.requests).toBe(3)
    const stop = page.getByRole('button', { name: 'Stop', exact: true })
    await page.locator('.toast').getByRole('button', { name: 'Dismiss notification', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.toast')).toHaveCount(0)
    await stop.focus(); await expect(stop).toBeInViewport()
    await page.screenshot({ path: testInfo.outputPath('cloud-video-stop-dark.png') })
    await page.keyboard.press('Enter')
    await expect(stop).toHaveCount(0); await expect.poll(() => state.aborted).toBe(2)
    await expect(page.locator('article.chat-message.assistant')).toHaveCount(1)
    expect(await page.evaluate(id => window.knowex.video.listKnowledge(id), firstVideo.videoId)).toHaveLength(1)
    const otherPath = join(root, 'other-cloud-video.webm'); await copyFile(path, otherPath)
    await composer.fill('Switch videos while waiting.'); await composer.press('Control+Enter')
    await expect.poll(() => state.requests).toBe(4)
    await choosePath(app, otherPath)
    await page.getByRole('button', { name: 'Open local video', exact: true }).click()
    await expect.poll(() => state.aborted).toBe(3)
    await page.locator('.workspace-tabs').getByRole('button', { name: 'Ask', exact: true }).click()
    await expect(page.locator('article.chat-message')).toHaveCount(0)
    await expect.poll(() => page.evaluate(async id => (await window.knowex.video.list()).find(item => item.videoId === id).conversation.length, firstVideo.videoId)).toBe(5)
    expect(await page.evaluate(id => window.knowex.video.listKnowledge(id), firstVideo.videoId)).toHaveLength(1)
    expect(knowex.errors).toEqual([])
  } finally { server.closeAllConnections(); server.close() }
})

test('long video conversations retain a visible composer while history scrolls', async ({ knowex }, testInfo) => {
  const { app, page, root } = knowex
  await openVideoWorkspace(knowex)
  const path = join(root, 'long-chat.webm'); await makeLocalVideo(page, path); await choosePath(app, path)
  await page.getByRole('button', { name: '打开本地视频', exact: true }).click()
  // The native picker only starts import; wait for its committed UI state
  // before writing synthetic history against the newly created video id.
  await expect(page.locator('.video-recent-card.active')).toContainText('long-chat.webm')
  await expect(page.getByRole('button', { name: '打开本地视频', exact: true })).toBeEnabled()
  await page.evaluate(async () => {
    const [video] = await window.knowex.video.list()
    await window.knowex.video.saveConversation({ videoId: video.videoId, conversation: Array.from({ length: 20 }, (_, i) => ({ id: `history-${i}`, role: i % 2 ? 'assistant' : 'user', content: `Synthetic history ${i}. `.repeat(12), createdAt: new Date().toISOString() })) })
  })
  await page.reload()
  await page.getByRole('tab', { name: '视频', exact: true }).click()
  await page.locator('.video-recent-card').click()
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
  const composer = page.locator('.video-context-panel .chat-input textarea')
  const history = page.locator('.video-chat-view .chat-messages')
  await expect(history.locator('article.chat-message')).toHaveCount(20)
  await expect(composer).toBeInViewport({ ratio: 1 })
  expect(await history.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true)
  await history.evaluate(node => { node.scrollTop = node.scrollHeight })
  await expect(composer).toBeInViewport({ ratio: 1 })
  await page.evaluate(async () => {
    const preferences = await window.knowex.preferences.get()
    await window.knowex.preferences.save({ ...preferences, appearance: { ...preferences.appearance, theme: 'dark' } })
    await window.knowex.language.set('en-US')
  })
  await page.reload(); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  await page.getByRole('tab', { name: 'Video', exact: true }).click(); await page.locator('.video-recent-card').click()
  await page.locator('.workspace-tabs').getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(composer).toBeInViewport({ ratio: 1 })
  await history.evaluate(node => { node.scrollTop = 0 })
  await composer.fill('Unsent draft while reviewing history.')
  for (const sample of await textContrasts(page.locator('.video-context-panel'), '.reading-answer p, .video-tabs button, .chat-input textarea')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('long-video-chat-dark.png') })
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeInViewport({ ratio: 1 })
  expect(knowex.errors).toEqual([])
})
