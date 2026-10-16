/** Installed, authenticated Codex through the actual reader's streaming path.
 * Only a generated PDF and synthetic text are submitted; no development is delegated. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'

test('Codex answers document evidence, persists the turn, and cancels a follow-up', async ({ knowex }, testInfo) => {
  const { app, page, root, workspace, errors } = knowex
  await finishOnboarding(page)
  await page.getByTitle('设置', { exact: true }).click()
  const dialog = page.locator('.settings-dialog')
  await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  const row = dialog.locator('.ai-local-tool-row').filter({ hasText: 'Codex CLI' })
  await expect(row.getByRole('button', { name: '添加', exact: true })).toBeEnabled({ timeout: 30_000 })
  await row.getByRole('button', { name: '添加', exact: true }).click()
  await dialog.getByLabel('连接名称', { exact: true }).fill('Codex 文献实测')
  await dialog.getByRole('button', { name: '保存连接', exact: true }).click()
  await dialog.locator('.ai-connection-card').filter({ hasText: 'Codex 文献实测' }).getByRole('button', { name: '设为当前', exact: true }).click()
  await page.keyboard.press('Escape')
  await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  const file = join(root, 'codex-evidence.pdf'); await writeSamplePdf(file); await choosePath(app, file)
  await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  // Seed one text annotation through the production contract, then use the UI.
  const { documentId, regionId } = await page.evaluate(async () => {
    const [document] = await window.knowex.document.list()
    const region = await window.knowex.region.createMarkup({ documentId: document.id, kind: 'highlight', pageOrSlide: 1, rect: { x: .08, y: .05, width: .7, height: .05 }, zoomAtCapture: 1.15, color: 'yellow', selectedText: 'Synthetic evidence: the sample label is KNOWEX-EVIDENCE-37; 19 + 23 = 42.' })
    return { documentId: document.id, regionId: region.note.id }
  })
  await page.locator('.document-item').filter({ hasText: 'codex-evidence' }).click()
  await page.locator('.workspace-tabs').getByRole('button', { name: '笔记', exact: true }).click()
  await page.locator('.saved-region-card').click()
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
  const controls = page.locator('.region-editor > .ai-model-controls')
  await controls.getByLabel('模型', { exact: true }).fill('gpt-6.1-sol')
  await controls.getByRole('combobox', { name: '推理强度', exact: true }).selectOption('low')
  const composer = page.locator('.chat-input textarea')
  await composer.fill('Read only the provided selected text. Return the sample label and the sum in one short Chinese sentence. Do not use tools, access files or delegate work.')
  await composer.press('Control+Enter')
  const answer = page.locator('article.chat-message.assistant').last()
  await expect(answer).toContainText('KNOWEX-EVIDENCE-37', { timeout: 90_000 })
  await expect(answer).toContainText('42')
  await expect(page.locator('.chat-message.pending')).toHaveCount(0)
  const readConversation = () => page.evaluate(async ({ documentId, regionId }) => (await window.knowex.region.list(documentId)).find(item => item.note.id === regionId).note.conversation, { documentId, regionId })
  await expect.poll(async () => (await readConversation()).at(-1)?.status).toBe('complete')
  const completed = await readConversation()
  expect(completed).toHaveLength(2)
  expect(completed[1].parentId).toBe(completed[0].id)
  expect(completed[1].trace).toMatchObject({ evidence: expect.stringContaining('KNOWEX-EVIDENCE-37'), imageCount: 0 })
  expect(completed[1].trace.inference).toMatchObject({ model: 'gpt-6.1-sol', reasoningEffort: 'low' })
  await expect.poll(async () => readFile(join(workspace, 'notes', documentId + '.md'), 'utf8')).toContain(completed[1].content)
  await answer.getByRole('button', { name: '摘录到笔记', exact: true }).click()
  await expect.poll(async () => page.evaluate(async ({ documentId, regionId }) => (await window.knowex.region.list(documentId)).find(item => item.note.id === regionId).note.annotation, { documentId, regionId })).toContain(completed[1].content)
  await page.screenshot({ path: testInfo.outputPath('codex-document-answer.png') })
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  // Immediate stop also exercises the interval before start() acknowledges.
  await composer.fill('Write a detailed explanation of the provided arithmetic example. Do not use tools or delegate work.')
  await page.getByRole('button', { name: '发送', exact: true }).click()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect.poll(async () => (await readConversation()).at(-1)?.status, { timeout: 15_000 }).toBe('cancelled')
  const cancelled = await readConversation(); expect(cancelled).toHaveLength(4)
  await page.reload()
  // The tab session now restores the selected evidence and Ask view directly.
  await expect(page.locator('.document-tabs').getByRole('tab', { name: 'codex-evidence', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.chat-input textarea')).toBeVisible()
  await expect(page.locator('article.chat-message.assistant')).toHaveCount(2)
  expect(await readConversation()).toEqual(cancelled)
  await page.screenshot({ path: testInfo.outputPath('codex-reopened.png') })
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  expect(errors).toEqual([])
})
