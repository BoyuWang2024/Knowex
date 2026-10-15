/** Renderer timing test with a deliberately held IPC start acknowledgement.
 * The real manager lifecycle has separate unit tests; installed CLI execution
 * is covered by codex-document.live.mjs, not simulated by this fixture. */
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'
import { openVideoWorkspace } from './video-fixture.mjs'

test('video Stop works before start acknowledges and early completions retain their save callback', async ({ knowex }, testInfo) => {
  const { app, page } = knowex
  await openVideoWorkspace(knowex)
  const executablePath = await app.evaluate(() => process.execPath)
  await page.evaluate(async executablePath => {
    await window.knowex.ai.saveConnection({ id: 'video-timing-fixture', name: 'Video CLI timing fixture', provider: 'codex', transport: 'codex-cli', executablePath, capabilities: { text: true, vision: false, streaming: false } })
    await window.knowex.ai.setActiveConnection('video-timing-fixture')
    await window.knowex.video.open({ url: 'https://www.bilibili.com/video/BV1wP4m1x7DQ' })
  }, executablePath)
  await page.route('https://player.bilibili.com/**', route => route.fulfill({ contentType: 'text/html', body: '<html><body>Timing fixture player</body></html>' }))
  await page.reload(); await page.getByRole('tab', { name: '视频', exact: true }).click()
  // Hold only transcript reads to reproduce late load completion overriding
  // a newer Ask navigation. No player or CLI execution is claimed here.
  await app.evaluate(({ ipcMain }) => {
    globalThis.knowexHeldTranscriptReads = []
    ipcMain.removeHandler('video:transcript-window')
    ipcMain.handle('video:transcript-window', () => new Promise(resolve => globalThis.knowexHeldTranscriptReads.push(resolve)))
  })
  await page.locator('.video-recent-card').click()
  await expect.poll(() => app.evaluate(() => globalThis.knowexHeldTranscriptReads.length)).toBeGreaterThan(0)
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
  await app.evaluate(() => globalThis.knowexHeldTranscriptReads.forEach(resolve => resolve([])))
  await expect(page.getByRole('button', { name: '打开本地视频', exact: true })).toBeEnabled()
  await expect(page.locator('.video-context-panel .chat-input textarea')).toBeVisible()
  await app.evaluate(({ ipcMain }) => {
    const fixture = { starts: [], cancelled: [], completed: [], reject: undefined }
    globalThis.knowexVideoTimingFixture = fixture
    for (const channel of ['video:agent-ask-start', 'ai:agent-cancel', 'video:agent-ask-complete']) ipcMain.removeHandler(channel)
    ipcMain.handle('video:agent-ask-start', (event, input) => {
      fixture.starts.push(input.requestId)
      if (fixture.starts.length === 1) return new Promise((_resolve, reject) => { fixture.reject = reject })
      event.sender.send('ai:agent-event', { requestId: input.requestId, event: { type: 'completed', output: 'Immediate video answer.' } })
      return { requestId: input.requestId }
    })
    ipcMain.handle('ai:agent-cancel', (_event, { requestId }) => {
      fixture.cancelled.push(requestId); fixture.reject?.(new Error('Request cancelled during preparation.'))
      return { cancelled: true }
    })
    ipcMain.handle('video:agent-ask-complete', (_event, input) => {
      fixture.completed.push(input)
      return { answer: input.answer, item: { id: input.requestId } }
    })
  })
  const composer = page.locator('.video-context-panel .chat-input textarea')
  await composer.fill('Cancel preparation.'); await composer.press('Control+Enter')
  await page.getByRole('button', { name: '停止', exact: true }).click()
  await expect(page.getByRole('button', { name: '停止', exact: true })).toHaveCount(0)
  const first = await app.evaluate(() => ({ starts: globalThis.knowexVideoTimingFixture.starts, cancelled: globalThis.knowexVideoTimingFixture.cancelled }))
  expect(first.starts[0]).toMatch(/^[0-9a-f-]{36}$/); expect(first.cancelled).toEqual(first.starts)
  for (let turn = 0; turn < 2; turn++) {
    await composer.fill('Immediate response.'); await composer.press('Control+Enter')
    await expect.poll(() => app.evaluate(() => globalThis.knowexVideoTimingFixture.completed.length)).toBe(turn + 1)
    await expect(page.locator('.chat-message.pending')).toHaveCount(0)
  }
  await expect.poll(() => page.evaluate(async () => (await window.knowex.video.list())[0].conversation.length)).toBe(5)
  const saved = await page.evaluate(async () => (await window.knowex.video.list())[0].conversation)
  expect(saved.filter(item => item.role === 'assistant').map(item => item.content)).toEqual(['Immediate video answer.', 'Immediate video answer.'])
  await page.screenshot({ path: testInfo.outputPath('video-preparation-retried.png') })
  expect(knowex.errors).toEqual([])
})

test('document Stop cancels before start acknowledges and immediate terminal events leave the next request usable', async ({ knowex }, testInfo) => {
  const { app, page, root, workspace } = knowex
  await finishOnboarding(page)
  const executablePath = await app.evaluate(() => process.execPath)
  await page.evaluate(async executablePath => {
    await window.knowex.ai.saveConnection({ id: 'cli-timing-fixture', name: 'CLI timing fixture', provider: 'codex', transport: 'codex-cli', executablePath, capabilities: { text: true, vision: false, streaming: false } })
    await window.knowex.ai.setActiveConnection('cli-timing-fixture')
  }, executablePath)
  await page.reload(); await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  const file = join(root, 'preparation.pdf'); await writeSamplePdf(file); await choosePath(app, file)
  await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  const locator = await page.evaluate(async () => {
    const [document] = await window.knowex.document.list()
    const region = await window.knowex.region.createMarkup({ documentId: document.id, kind: 'highlight', pageOrSlide: 1, rect: { x: .08, y: .05, width: .7, height: .05 }, zoomAtCapture: 1, color: 'yellow', selectedText: 'Synthetic preparation evidence.' })
    return { documentId: document.id, regionId: region.note.id }
  })
  await page.locator('.document-item').filter({ hasText: 'preparation' }).click()
  await page.locator('.workspace-tabs').getByRole('button', { name: '笔记', exact: true }).click(); await page.locator('.saved-region-card').click()
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
  await app.evaluate(({ ipcMain }) => {
    const fixture = { starts: [], cancelled: [], reject: undefined }
    globalThis.knowexPreparationTimingFixture = fixture
    ipcMain.removeHandler('ai:agent-start'); ipcMain.removeHandler('ai:agent-cancel')
    ipcMain.handle('ai:agent-start', (event, input) => {
      fixture.starts.push(input.requestId)
      if (fixture.starts.length === 1) return new Promise((_resolve, reject) => { fixture.reject = reject })
      event.sender.send('ai:agent-event', { requestId: input.requestId, event: { type: 'completed', output: 'Immediate synthetic answer.' } })
      return { requestId: input.requestId }
    })
    ipcMain.handle('ai:agent-cancel', (_event, { requestId }) => {
      fixture.cancelled.push(requestId)
      fixture.reject?.(new Error('Request cancelled during preparation.'))
      return { cancelled: true }
    })
  })
  const composer = page.locator('.chat-input textarea')
  const conversation = () => page.evaluate(async ({ documentId, regionId }) => (await window.knowex.region.list(documentId)).find(region => region.note.id === regionId).note.conversation, locator)
  await composer.fill('Stop this synthetic request during preparation.'); await composer.press('Control+Enter')
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect.poll(async () => (await conversation()).at(-1)?.status).toBe('cancelled')
  const ids = await app.evaluate(() => ({ starts: globalThis.knowexPreparationTimingFixture.starts, cancelled: globalThis.knowexPreparationTimingFixture.cancelled }))
  expect(ids.starts[0]).toMatch(/^[0-9a-f-]{36}$/); expect(ids.cancelled).toEqual(ids.starts)
  for (let turn = 0; turn < 2; turn += 1) {
    await composer.fill('Return an immediate synthetic response.'); await composer.press('Control+Enter')
    await expect.poll(async () => (await conversation()).length).toBe(4 + turn * 2)
    await expect(page.locator('.chat-message.pending')).toHaveCount(0)
  }
  expect((await conversation()).filter(message => message.role === 'assistant').map(message => message.status)).toEqual(['cancelled', 'complete', 'complete'])
  await page.screenshot({ path: testInfo.outputPath('preparation-cancelled-and-retried.png') })
  expect(knowex.errors).toEqual([])
})
