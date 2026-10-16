/** Reproduces the reported text-test-success / screenshot-failure regression.
 * Uses the saved CLI path/model only; all images, profiles and notes are synthetic. */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'

test('existing Codex connection reads a captured PDF image and saves its answer without reconfiguration', async ({ knowex }, testInfo) => {
  test.setTimeout(240_000)
  const { app, page, root, workspace, errors } = knowex
  await finishOnboarding(page)
  // Opt-in to the user's public connection choices, never copy credentials,
  // workspace content, other connections, or account files into the fixture.
  let connection
  if (process.env.KNOWEX_LIVE_CONFIG) {
    const config = JSON.parse(await readFile(process.env.KNOWEX_LIVE_CONFIG, 'utf8'))
    const saved = config.ai.connections.find(item => item.id === config.ai.activeConnectionId)
    expect(saved.transport).toBe('codex-cli')
    connection = { id: 'saved-codex', name: 'Codex 截图实测', provider: 'codex', transport: 'codex-cli', executablePath: saved.executablePath, model: saved.model, reasoningEffort: saved.reasoningEffort, timeoutMs: saved.timeoutMs }
  } else {
    const [detected] = await page.evaluate(() => window.knowex.ai.detectLocalTools())
    expect(detected.status).toBe('available')
    connection = { id: 'saved-codex', name: 'Codex 截图实测', provider: 'codex', transport: 'codex-cli', executablePath: detected.executablePath, timeoutMs: 90_000 }
  }
  const profile = await app.evaluate(({ app }) => app.getPath('userData'))
  const path = join(profile, 'config.json')
  const original = JSON.parse(await readFile(path, 'utf8'))
  // Exact pre-fix format: text-only hard-coded capabilities and no upgrade flag.
  original.ai.connections.push({ ...connection, capabilities: { text: true, vision: false, streaming: false }, createdAt: '2026-01-01', updatedAt: '2026-01-01' })
  original.ai.activeConnectionId = connection.id
  original.app = { ...original.app, zoteroAutoSync: false }
  await writeFile(path, JSON.stringify(original))
  await page.reload()
  const upgraded = await page.evaluate(() => window.knowex.ai.getSettings())
  expect(upgraded.connections.find(item => item.id === connection.id)).toMatchObject({ capabilities: { vision: true }, configured: true, hasSecret: false })

  await page.getByTitle('设置', { exact: true }).click()
  const dialog = page.locator('.settings-dialog')
  await dialog.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'AI 连接' }) }).click()
  await dialog.locator('.ai-connection-card').filter({ hasText: connection.name }).getByRole('button', { name: '编辑', exact: true }).click()
  const imageTest = dialog.getByRole('button', { name: '测试图片能力', exact: true })
  await expect(imageTest).toBeEnabled()
  await imageTest.focus()
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: '图片测试中...', exact: true })).toBeVisible()
  await expect(imageTest).toBeEnabled({ timeout: 100_000 })
  await expect(dialog.locator('.ai-verification-panel')).toContainText(/图片:\s*已验证/)
  await page.screenshot({ path: testInfo.outputPath('codex-image-verified.png') })
  await dialog.getByRole('button', { name: '保存连接', exact: true }).click()
  await page.keyboard.press('Escape')

  await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  // Wait for the first picker/IPC to finish before supplying the next path.
  await expect(page.getByRole('button', { name: '打开文件', exact: true }).first()).toBeVisible()
  const pdf = join(root, 'snapshot-evidence.pdf')
  await writeSamplePdf(pdf)
  await choosePath(app, pdf)
  await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  await expect(page.locator('.reader-loading')).toHaveCount(0)
  await page.locator('.capture-button').click()
  const stage = await page.locator('.page-stage').first().boundingBox()
  await page.mouse.move(stage.x + stage.width * .06, stage.y + stage.height * .045)
  await page.mouse.down()
  await page.mouse.move(stage.x + stage.width * .72, stage.y + stage.height * .12, { steps: 8 })
  await page.mouse.up()
  await page.locator('.capture-actions .primary').click()
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
  const composer = page.locator('.chat-input textarea')
  await composer.fill('请识别所附截图中的英文标题，只输出图片里的原文。不要调用工具、读取文件或委派任务。')
  await composer.press('Control+Enter')
  const answer = page.locator('article.chat-message.assistant .reading-answer').last()
  await expect(answer).toContainText('Knowex test document', { timeout: 100_000 })
  await expect(page.locator('.chat-message.pending')).toHaveCount(0)
  const record = await page.evaluate(async () => {
    const [doc] = await window.knowex.document.list()
    return { ...(await window.knowex.region.list(doc.id))[0], testDocumentId: doc.id }
  })
  expect(record.note.conversation.at(-1)).toMatchObject({ status: 'complete', trace: { imageCount: 1 } })
  expect(record.asset.selectedText ?? '').toBe('') // answer must come from pixels
  await page.locator('article.chat-message.assistant').last().getByRole('button', { name: '摘录到笔记', exact: true }).click()
  await expect.poll(() => readFile(join(workspace, 'notes', record.testDocumentId + '.md'), 'utf8')).toContain('Knowex test document')
  await page.screenshot({ path: testInfo.outputPath('codex-snapshot-answer.png') })
  const notesTab = page.locator('.workspace-tabs').getByRole('button', { name: '笔记', exact: true })
  await notesTab.focus(); await page.keyboard.press('Enter')
  await page.locator('.image-ocr-panel summary').focus(); await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: '识别服务', exact: true })).toHaveValue(connection.id)
  await page.getByRole('button', { name: '识别文字', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '识别结果', exact: true })).toHaveValue(/Knowex test document/, { timeout: 100_000 })
  await page.getByRole('button', { name: '追加到笔记', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '批注', exact: true })).toHaveValue(/Knowex test document[\s\S]+Knowex test document/)
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
  await page.reload()
  await expect(page.locator('article.chat-message.assistant .reading-answer')).toContainText('Knowex test document')
  expect(errors).toEqual([])
})
