/** Video record editing uses synthetic workspace data. Real persistence tests
 * exercise IPC and Markdown; delayed handlers isolate renderer response ownership. */
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, choosePath } from './fixtures.mjs'
import { openVideoWorkspace, makeLocalVideo } from './video-fixture.mjs'
import { textContrasts } from './visual-checks.mjs'

async function setup(knowex) {
  const { page, app, root, workspace } = knowex
  await openVideoWorkspace(knowex)
  const path = join(root, 'record.webm'); await makeLocalVideo(page, path); await choosePath(app, path)
  await page.getByRole('button', { name: '打开本地视频', exact: true }).click()
  // Clicking starts asynchronous native-file import. Seed records only after
  // the real UI has received the committed video and finished its open workflow.
  await expect(page.locator('.video-recent-card.active')).toContainText('record.webm')
  await expect(page.getByRole('button', { name: '打开本地视频', exact: true })).toBeEnabled()
  await expect.poll(() => page.locator('.video-stage video').evaluate(video => video.readyState)).toBeGreaterThanOrEqual(2)
  const [video] = await page.evaluate(() => window.knowex.video.list())
  const indexPath = join(workspace, '.knowex/index.json')
  const index = JSON.parse(await readFile(indexPath, 'utf8'))
  const item = { id: 'record-fixture', videoId: video.videoId, timestampSeconds: 1, question: 'Synthetic record question', answer: 'Synthetic record answer', userUnderstanding: 'Saved understanding', status: 'unresolved', important: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  index.videoKnowledgeItems.push(item)
  await writeFile(indexPath, JSON.stringify(index))
  await page.reload(); await page.getByRole('tab', { name: '视频', exact: true }).click(); await page.locator('.video-recent-card').click()
  await records(page)
  return { video, item, card: page.locator('.video-record-card'), note: join(workspace, 'notes/videos', `${video.videoId}.md`) }
}
async function records(page, english = false) {
  await page.locator('.workspace-tabs').getByRole('button', { name: english ? 'Notes' : '笔记', exact: true }).click()
}

test('video understanding survives views, reports write failure, retries and reopens its Markdown', async ({ knowex }, testInfo) => {
  const { page, app, workspace, root } = knowex
  const { card, note } = await setup(knowex)
  const draft = card.getByRole('textbox', { name: '我的理解' })
  await draft.fill('保留我的草稿')
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
  await records(page)
  await expect(draft).toHaveValue('保留我的草稿')
  const other = join(root, 'other.webm'); await copyFile(join(root, 'record.webm'), other); await choosePath(app, other)
  await page.getByRole('button', { name: '打开本地视频', exact: true }).click()
  await expect(page.locator('.video-recent-card.active')).toContainText('other.webm')
  await page.locator('.video-recent-card').filter({ hasText: 'record.webm' }).click(); await records(page)
  await expect(draft).toHaveValue('保留我的草稿')
  // A temporary file at the note directory forces the real filesystem projection
  // to fail after the canonical record write. Only this fixture is affected.
  const directory = join(workspace, 'notes/videos'), backup = join(workspace, 'notes/videos-backup')
  await rename(directory, backup); await writeFile(directory, 'fixture obstruction')
  await card.getByRole('button', { name: '保存', exact: true }).click()
  await expect(card.getByRole('alert')).toBeVisible()
  await expect(draft).toHaveValue('保留我的草稿')
  await rm(directory); await rename(backup, directory)
  await card.getByRole('button', { name: '重试', exact: true }).click()
  await expect(card.getByRole('status')).toHaveText('已保存')
  expect(await readFile(note, 'utf8')).toContain('保留我的草稿')
  await card.getByRole('button', { name: '重要', exact: true }).click()
  await expect(card.getByRole('button', { name: '重要', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await card.getByRole('button', { name: '已解决', exact: true }).focus(); await page.keyboard.press('Enter')
  await expect(card.getByRole('button', { name: '已解决', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.evaluate(async () => {
    const preferences = await window.knowex.preferences.get()
    await window.knowex.preferences.save({ ...preferences, appearance: { ...preferences.appearance, theme: 'dark' } })
    await window.knowex.language.set('en-US')
  })
  await page.reload(); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  await page.getByRole('tab', { name: 'Video', exact: true }).click(); await page.locator('.video-recent-card').filter({ hasText: 'record.webm' }).click(); await records(page, true)
  await expect(card.getByRole('textbox', { name: 'My Understanding' })).toHaveValue('保留我的草稿')
  await expect(card.getByRole('button', { name: 'Resolved', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await card.getByRole('textbox').fill('English keyboard edit')
  await card.getByRole('button', { name: 'Save', exact: true }).focus(); await page.keyboard.press('Enter')
  await expect(card.getByRole('status')).toHaveText('Saved')
  for (const sample of await textContrasts(card, 'textarea, strong, p, label span, button, [role=status]')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('video-record-dark-en.png') })
  expect(await readFile(note, 'utf8')).toContain('English keyboard edit')
  expect(knowex.errors).toEqual([])
})

test('a delayed video save cannot clear text typed while saving', async ({ knowex }) => {
  const { page, app } = knowex
  const { card, item } = await setup(knowex)
  await app.evaluate(({ ipcMain }, record) => {
    ipcMain.removeHandler('video:knowledge-update')
    ipcMain.handle('video:knowledge-update', (_event, input) => new Promise(resolve => {
      globalThis.releaseRecordSave = () => resolve({ ...record, ...input })
    }))
  }, item)
  await card.getByRole('textbox').fill('First draft')
  await card.getByRole('button', { name: '保存', exact: true }).click()
  await expect(card.getByRole('status')).toHaveText('正在保存…')
  await card.getByRole('textbox').fill('Newer draft')
  await app.evaluate(() => globalThis.releaseRecordSave())
  await expect(card.getByRole('textbox')).toHaveValue('Newer draft')
  await expect(card.getByRole('status')).toHaveText('未保存')
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click(); await records(page)
  await expect(card.getByRole('textbox')).toHaveValue('Newer draft')
  expect(knowex.errors).toEqual([])
})

test('switching workspace clears video state and ignores a late record response', async ({ knowex }) => {
  const { page, app, root } = knowex
  const { card, item } = await setup(knowex)
  await app.evaluate(({ ipcMain }, record) => {
    ipcMain.removeHandler('video:knowledge-update')
    ipcMain.handle('video:knowledge-update', (_event, input) => new Promise(resolve => { globalThis.releaseRecordSave = () => resolve({ ...record, ...input }) }))
  }, item)
  await card.getByRole('textbox').fill('Workspace A draft')
  await card.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.releaseRecordSave))).toBe(true)
  const second = join(root, 'workspace-two'); await mkdir(second); await choosePath(app, second)
  await page.locator('.workspace-pill').click()
  await expect(page.locator('.video-stage')).toHaveCount(0)
  await expect(page.locator('.video-recent-card')).toHaveCount(0)
  await app.evaluate(() => globalThis.releaseRecordSave())
  await expect(card).toHaveCount(0)
  expect(await page.evaluate(() => window.knowex.video.list())).toEqual([])
  expect(knowex.errors).toEqual([])
})

test('an earlier save receipt cannot overwrite a later save after remounting the record', async ({ knowex }) => {
  const { page, app } = knowex
  const { card, item } = await setup(knowex)
  await app.evaluate(({ ipcMain }, record) => {
    globalThis.recordSaves = []
    ipcMain.removeHandler('video:knowledge-update')
    ipcMain.handle('video:knowledge-update', (_event, input) => new Promise(resolve => { globalThis.recordSaves.push(() => resolve({ ...record, ...input })) }))
  }, item)
  await card.getByRole('textbox').fill('Earlier save')
  await card.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.recordSaves.length)).toBe(1)
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click(); await records(page)
  await card.getByRole('textbox').fill('Latest save')
  await card.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.recordSaves.length)).toBe(2)
  await app.evaluate(() => globalThis.recordSaves[1]())
  await expect(card.getByRole('status')).toHaveText('已保存')
  await app.evaluate(() => globalThis.recordSaves[0]())
  await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click(); await records(page)
  await expect(card.getByRole('textbox')).toHaveValue('Latest save')
  expect(knowex.errors).toEqual([])
})
