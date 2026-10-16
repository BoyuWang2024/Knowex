/** Opt-in real Zotero read/import regression through the production Electron UI.
 * Set KNOWEX_ZOTERO_LIVE_ATTACHMENT to comma-separated local PDF keys with annotations.
 * Only GET requests reach Zotero; copies/notes stay in the isolated test workspace.
 * Private titles, notes and screenshots are confined to ignored test output. */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'

const keys = process.env.KNOWEX_ZOTERO_LIVE_ATTACHMENT?.split(',').map(key => key.trim()).filter(Boolean) || [undefined]
const base = 'http://127.0.0.1:23119/api/users/0'
async function get(path) {
  const response = await fetch(base + path, { headers: { 'Zotero-API-Version': '3' }, signal: AbortSignal.timeout(15_000) })
  expect(response.ok, `Zotero GET ${path}`).toBe(true)
  return response
}
async function all(path) {
  const items = []
  for (let start = 0; ; start += 100) {
    const batch = await (await get(`${path}${path.includes('?') ? '&' : '?'}limit=100&start=${start}`)).json()
    items.push(...batch)
    if (batch.length < 100) return items
  }
}
function hash(bytes) { return createHash('sha256').update(bytes).digest('hex') }

for (const [caseIndex, key] of keys.entries()) test(`real Zotero sample ${caseIndex + 1} lists PDFs and imports annotations exactly once without modifying the source`, async ({ knowex }, testInfo) => {
  test.skip(!key, 'Explicit local PDF selection is required; no arbitrary user document is selected by the suite.')
  const { app, page, workspace, errors } = knowex
  const item = await (await get(`/items/${key}`)).json()
  const filePath = fileURLToPath((await (await get(`/items/${key}/file/view/url`)).text()).trim())
  const beforeHash = hash(await readFile(filePath))
  const rawAttachments = (await all('/items?itemType=attachment')).filter(item => item.data.contentType === 'application/pdf' || /\.pdf$/i.test(item.data.filename || ''))
  // Independent library-level query catches children defaults silently omitting annotations.
  const annotations = (await all('/items?itemType=annotation')).filter(item => item.data.parentItem === key)
  expect(annotations.length, 'Select a PDF containing real Zotero annotations').toBeGreaterThan(0)
  await finishOnboarding(page)
  await page.evaluate(async () => {
    const preferences = await window.knowex.preferences.get()
    await window.knowex.preferences.save({ ...preferences, zoteroAutoSync: false })
  })
  await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  await page.getByRole('button', { name: '从 Zotero 打开', exact: true }).click()
  const picker = page.locator('.zotero-dialog')
  await expect(picker.locator('.zotero-status')).toHaveClass(/ready/)
  await expect(picker.locator('.dialog-actions .primary')).toBeEnabled({ timeout: 30_000 })
  const attachments = await page.evaluate(() => window.knowex.zotero.list())
  expect(attachments.map(item => item.key).sort()).toEqual(rawAttachments.map(item => item.key).sort())
  const selected = attachments.find(item => item.key === key)
  expect(selected).toBeTruthy()
  const button = picker.locator('.zotero-tree-item').filter({ has: page.getByText(selected.title, { exact: true }) }).first()
  const ancestors = button.locator('xpath=ancestor::details')
  for (let index = 0; index < await ancestors.count(); index++) {
    const folder = ancestors.nth(index)
    if (!await folder.evaluate(node => node.open)) await folder.locator(':scope > summary').click()
  }
  await button.click()
  const sync = page.locator('.zotero-sync-dialog')
  await expect(sync.getByRole('checkbox').nth(0)).toBeChecked()
  await expect(sync.getByRole('checkbox').nth(1)).not.toBeChecked()
  await sync.locator('.dialog-actions .primary').click()
  await expect(sync).toHaveCount(0, { timeout: 30_000 })
  await expect(page.locator('.textLayer').first()).toBeVisible({ timeout: 30_000 })
  const document = (await page.evaluate(() => window.knowex.document.list())).find(item => item.zoteroItemKey === key)
  expect(document).toMatchObject({ title: selected.title, source: 'zotero', zoteroItemKey: key })
  expect(document.collectionPath).toEqual(selected.collectionPaths[0])
  const copiedPath = relative(workspace, document.sourcePath)
  expect(isAbsolute(copiedPath) || copiedPath.startsWith('..')).toBe(false)
  expect(hash(await readFile(document.sourcePath))).toBe(beforeHash)
  const records = await page.evaluate(id => window.knowex.region.list(id), document.id)
  const actualAnnotationKeys = records.filter(record => annotations.some(item => item.key === record.asset.externalKey)).map(record => record.asset.externalKey).sort()
  expect(actualAnnotationKeys).toEqual(annotations.map(item => item.key).sort())
  for (const annotation of annotations) {
    const record = records.find(record => record.asset.externalKey === annotation.key)
    expect(record.asset.selectedText).toBe((annotation.data.annotationText || '').trim())
    expect(record.note.annotation).toBe((annotation.data.annotationComment || '').trim())
    const pageIndex = JSON.parse(annotation.data.annotationPosition).pageIndex
    expect(record.asset.anchor.pageOrSlide).toBe(pageIndex + 1)
  }
  // Zotero notes follow collection folders, unlike ordinary local PDF notes.
  const paths = await page.evaluate(id => window.knowex.workspace.paths(id), document.id)
  const markdown = await readFile(paths.documentNotePath, 'utf8')
  for (const annotation of annotations) expect(markdown).toContain(`Z-${annotation.key}`)
  const importedAgain = await page.evaluate(key => window.knowex.zotero.open(key, { importAnnotations: true, exportKnowex: false }), key)
  expect(importedAgain.importedCount).toBe(0)
  expect(importedAgain.exportedCount).toBe(0)
  expect((await page.evaluate(id => window.knowex.region.list(id), document.id)).map(item => item.note.id).sort()).toEqual(records.map(item => item.note.id).sort())
  await page.reload()
  await expect(page.locator('.textLayer').first()).toBeVisible({ timeout: 30_000 })
  expect((await page.evaluate(id => window.knowex.region.list(id), document.id)).length).toBe(records.length)
  expect(hash(await readFile(filePath))).toBe(beforeHash)
  expect(await (await get(`/items/${key}`)).json()).toEqual(item)
  await page.locator('.workspace-tabs').getByRole('button', { name: '笔记', exact: true }).click()
  await expect(page.locator('.saved-region-card')).toHaveCount(records.length)
  await page.screenshot({ path: testInfo.outputPath('zotero-imported.png') })
  await testInfo.attach('live-summary', { body: JSON.stringify({ pdfCount: attachments.length, annotationCount: annotations.length, importedRecords: records.length, sourceUnchanged: true }), contentType: 'application/json' })
  expect(errors).toEqual([])
})
