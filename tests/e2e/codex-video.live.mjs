/** Real installed Codex, production video IPC and saved Markdown. A generated
 * video and synthetic transcript are the only evidence; no task is delegated. */
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { test, expect, choosePath } from './fixtures.mjs'
import { openVideoWorkspace, makeLocalVideo } from './video-fixture.mjs'

test('Codex answers local video evidence, saves a note, stops a follow-up and restores the chat', async ({ knowex }, testInfo) => {
  const { app, page, root, workspace } = knowex
  await openVideoWorkspace(knowex)
  await page.getByTitle('设置', { exact: true }).click()
  const dialog = page.locator('.settings-dialog')
  await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  const row = dialog.locator('.ai-local-tool-row').filter({ hasText: 'Codex CLI' })
  await expect(row.getByRole('button', { name: '添加', exact: true })).toBeEnabled({ timeout: 30_000 })
  await row.getByRole('button', { name: '添加', exact: true }).click()
  await dialog.getByLabel('连接名称', { exact: true }).fill('Codex 视频实测')
  await dialog.getByRole('button', { name: '保存连接', exact: true }).click()
  await dialog.locator('.ai-connection-card').filter({ hasText: 'Codex 视频实测' }).getByRole('button', { name: '设为当前', exact: true }).click()
  await page.keyboard.press('Escape')
  const path = join(root, 'codex-video.webm'); await makeLocalVideo(page, path); await choosePath(app, path)
  await page.getByRole('button', { name: '打开本地视频', exact: true }).click()
  // Native import is asynchronous; use its completed UI state before seeding evidence.
  await expect(page.locator('.video-recent-card.active')).toContainText('codex-video.webm')
  await expect(page.getByRole('button', { name: '打开本地视频', exact: true })).toBeEnabled()
  const videoId = await page.evaluate(async () => {
    const [video] = await window.knowex.video.list()
    await window.knowex.video.importTranscript({ videoId: video.videoId, segments: [{ startTimeSeconds: 0, endTimeSeconds: 2, text: 'Synthetic evidence: the sample label is KNOWEX-VIDEO-29; 17 + 25 = 42.' }] })
    return video.videoId
  })
  await page.locator('.video-recent-card').click()
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
  const composer = page.locator('.video-context-panel .chat-input textarea')
  await composer.fill('Read only the provided transcript. Return its sample label and sum in one short Chinese sentence. Do not use tools, access files or delegate work.')
  await composer.press('Control+Enter')
  // Match only the answer body, never the hidden evidence trace on failures.
  const answer = page.locator('article.chat-message.assistant .reading-answer').last()
  await expect(answer).toContainText('KNOWEX-VIDEO-29', { timeout: 90_000 }); await expect(answer).toContainText('42')
  await expect(page.locator('.chat-message.pending')).toHaveCount(0)
  const records = await page.evaluate(videoId => window.knowex.video.listKnowledge(videoId), videoId)
  expect(records).toHaveLength(1); expect(records[0].transcript).toContain('KNOWEX-VIDEO-29')
  expect(records[0].timestampSeconds).toBe(0)
  await expect.poll(() => readFile(join(workspace, 'notes', 'videos', videoId + '.md'), 'utf8')).toContain(records[0].answer)
  await composer.fill('Explain the arithmetic in detail. Do not use tools or delegate work.'); await composer.press('Control+Enter')
  await page.getByRole('button', { name: '停止', exact: true }).click()
  await expect(page.getByRole('button', { name: '停止', exact: true })).toHaveCount(0, { timeout: 15_000 })
  expect(await page.evaluate(videoId => window.knowex.video.listKnowledge(videoId), videoId)).toHaveLength(1)
  await expect.poll(() => page.evaluate(async () => (await window.knowex.video.list())[0].conversation.length)).toBe(3)
  const saved = await page.evaluate(async () => (await window.knowex.video.list())[0].conversation)
  await page.reload(); await page.getByRole('tab', { name: '视频', exact: true }).click(); await page.locator('.video-recent-card').click()
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
  await expect(page.locator('article.chat-message.assistant')).toContainText('KNOWEX-VIDEO-29')
  expect(await page.evaluate(async () => (await window.knowex.video.list())[0].conversation)).toEqual(saved)
  await page.screenshot({ path: testInfo.outputPath('codex-video-reopened.png') })
  expect(knowex.errors).toEqual([])
})
