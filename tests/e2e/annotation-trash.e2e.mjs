/** Annotation drafts, real trash indexes and Markdown retry use an isolated
 * synthetic PDF. Only the note projection is deliberately made unavailable. */
import { join } from 'node:path'
import { mkdir, readFile, rename, rmdir } from 'node:fs/promises'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'
import { textContrasts } from './visual-checks.mjs'

async function prepare({ page, app, root, workspace }) {
  await finishOnboarding(page)
  await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  const pdf = join(root, 'annotation-fixture.pdf')
  await writeSamplePdf(pdf)
  await choosePath(app, pdf)
  await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
  await expect(page.locator('.textLayer').first()).toContainText('Knowex test document')
  const region = await page.evaluate(async () => {
    const doc = (await window.knowex.document.list())[0]
    return window.knowex.region.createMarkup({ documentId: doc.id, kind: 'note', pageOrSlide: 1, rect: { x: .1, y: .1, width: .2, height: .1 }, zoomAtCapture: 1, color: 'yellow' })
  })
  await page.reload()
  await expect(page.locator('.textLayer').first()).toContainText('Knowex test document')
  await page.locator('.workspace-tabs').getByRole('button', { name: '笔记', exact: true }).click()
  await page.locator('.saved-region-card').first().click()
  return region
}

test('cancelled annotation deletion retains the draft, focus and automatic save', async ({ knowex }, testInfo) => {
  const { page, app } = knowex
  const region = await prepare(knowex)
  const annotation = page.getByRole('textbox', { name: '批注', exact: true })
  await annotation.fill('Synthetic draft must survive cancelling delete.')
  const remove = page.locator('.editor-actions').getByRole('button', { name: '删除', exact: true })
  await remove.click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
  await dialog.getByRole('button', { name: '移入回收站', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(remove).toBeFocused()
  await expect(annotation).toHaveValue('Synthetic draft must survive cancelling delete.')
  await expect.poll(() => page.evaluate(async id => (await window.knowex.region.list(id))[0].note.annotation, region.asset.anchor.documentId)).toBe('Synthetic draft must survive cancelling delete.')
  await expect.poll(() => page.evaluate(() => window.knowex.region.listTrash())).toEqual([])
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '外观' }) }).click()
  await page.getByRole('combobox', { name: '界面主题', exact: true }).selectOption('dark')
  await page.locator('.settings-pane-actions .primary').click()
  await expect(page.locator('.settings-saved')).toBeVisible()
  await page.keyboard.press('Escape')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ width: 980, height: 680 }))
  await expect(page.locator('.memory-entry.button')).toHaveCSS('background-color', 'rgb(25, 31, 48)')
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await page.locator('.editor-actions').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toContainText('Move annotation to Trash?')
  for (const sample of await textContrasts(page.getByRole('alertdialog'), 'h2, p, .checkbox-field span, .dialog-actions button')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('annotation-delete-confirm.png') })
  await page.keyboard.press('Escape')
  expect(knowex.errors).toEqual([])
})

test('trash preserves the latest draft and retries a failed Markdown projection before restoration', async ({ knowex }) => {
  const { page, workspace } = knowex
  const region = await prepare(knowex)
  const annotation = page.getByRole('textbox', { name: '批注', exact: true })
  await annotation.fill('Synthetic latest draft preserved in Trash.')
  await page.locator('.editor-actions').getByRole('button', { name: '删除', exact: true }).click()
  // Wait for the normal autosave before making only the deletion projection fail.
  await expect.poll(() => page.evaluate(async id => (await window.knowex.region.list(id))[0].note.annotation, region.asset.anchor.documentId)).toBe('Synthetic latest draft preserved in Trash.')
  const path = join(workspace, 'notes', `${region.asset.anchor.documentId}.md`)
  const backup = `${path}.test-backup`
  await rename(path, backup); await mkdir(path)
  await page.getByRole('alertdialog').getByRole('button', { name: '移入回收站', exact: true }).click()
  await expect.poll(() => page.evaluate(async () => (await window.knowex.region.listTrash()).length)).toBe(1)
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await expect(page.getByRole('alertdialog').getByRole('button', { name: '移入回收站', exact: true })).toBeEnabled()
  await rmdir(path); await rename(backup, path)
  await page.getByRole('alertdialog').getByRole('button', { name: '移入回收站', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await page.locator('.trash-toggle').click()
  await expect(page.locator('.trash-card')).toHaveCount(1)
  expect(await page.evaluate(async () => (await window.knowex.region.listTrash())[0].region.note.annotation)).toBe('Synthetic latest draft preserved in Trash.')
  await page.getByRole('button', { name: '恢复批注', exact: true }).click()
  await expect(annotation).toHaveValue('Synthetic latest draft preserved in Trash.')
  expect(await readFile(path, 'utf8')).toContain('Synthetic latest draft preserved in Trash.')
  await expect.poll(() => page.evaluate(() => window.knowex.region.listTrash())).toEqual([])
  expect(knowex.errors).toEqual([])
})
