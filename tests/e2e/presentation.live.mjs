/** Optional real LibreOffice acceptance. Inputs must be synthetic two-page
 * presentations A/B; all source mutations stay within the fixture workspace. */
import { cp, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'

const fixtures = process.env.KNOWEX_PRESENTATION_FIXTURE_ROOT
test('real PPT and PPTX imports isolate same-named sources and retain notes and last readable copies', async ({ knowex }, testInfo) => {
  test.skip(!fixtures, 'Set KNOWEX_PRESENTATION_FIXTURE_ROOT and provide LibreOffice on PATH.')
  const { app, page, root, workspace, errors } = knowex
  await cp(fixtures, join(root, 'presentations'), { recursive: true })
  await finishOnboarding(page)
  await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  const open = async (folder, extension, label) => {
    const source = join(root, 'presentations', folder, `sample.${extension}`)
    const expectedId = `doc-${createHash('sha256').update(`local:${source.toLowerCase()}`).digest('hex').slice(0, 24)}`
    const previous = await page.evaluate(async id => (await window.knowex.document.list()).find(item => item.id === id)?.openedAt, expectedId)
    await choosePath(app, source)
    await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
    await expect.poll(() => page.evaluate(async id => (await window.knowex.document.list()).find(item => item.id === id)?.openedAt ?? '', expectedId), { timeout: 45_000 }).not.toBe(previous ?? '')
    await expect(page.locator('.textLayer').first()).toContainText(`KNOWEX PRESENTATION ${label} PAGE 1`, { timeout: 45_000 })
    await expect(page.locator('.reader-loading')).toHaveCount(0)
    return page.evaluate(async id => (await window.knowex.document.list()).find(item => item.id === id), expectedId)
  }
  const first = await open('a', 'pptx', 'A')
  const note = await page.evaluate(async id => window.knowex.region.createMarkup({ documentId: id, kind: 'highlight', pageOrSlide: 1, rect: { x: .1, y: .1, width: .4, height: .1 }, zoomAtCapture: 1, color: 'yellow', selectedText: 'Synthetic presentation note retained across imports.' }), first.id)
  const firstBytes = await readFile(first.sourcePath)
  const second = await open('b', 'pptx', 'B')
  expect(second.id).not.toBe(first.id)
  expect(second.sourcePath).not.toBe(first.sourcePath)
  expect(await readFile(first.sourcePath)).toEqual(firstBytes)
  const legacy = await open('legacy', 'ppt', 'A')
  expect(legacy.kind).toBe('ppt')
  expect(legacy.id).not.toBe(first.id)
  // The user-facing page control verifies the converted deck has both slides.
  await page.locator('.page-control input').fill('2')
  await page.locator('.page-control input').press('Enter')
  await expect(page.locator('[data-page-number="2"] .textLayer')).toContainText('KNOWEX PRESENTATION A PAGE 2')
  await open('a', 'pptx', 'A')
  expect(await page.evaluate(id => window.knowex.region.list(id), first.id)).toContainEqual(note)
  await page.screenshot({ path: testInfo.outputPath('pptx-import.png') })
  const beforeFailure = await readFile(first.sourcePath)
  await writeFile(join(root, 'presentations', 'a', 'sample.pptx'), 'invalid presentation')
  await choosePath(app, join(root, 'presentations', 'a', 'sample.pptx'))
  const failure = await page.evaluate(async () => { try { await window.knowex.document.open(); return '' } catch (error) { return String(error) } })
  expect(failure).toMatch(/convert|PDF|LibreOffice|presentation/i)
  expect(await readFile(first.sourcePath)).toEqual(beforeFailure)
  await page.reload()
  await expect(page.locator('.textLayer').first()).toContainText('KNOWEX PRESENTATION A PAGE 1')
  expect(await page.evaluate(id => window.knowex.region.list(id), first.id)).toContainEqual(note)
  await testInfo.attach('conversion-summary', { body: JSON.stringify({ formats: ['ppt', 'pptx'], pages: 2, distinctDocuments: new Set([first.id, second.id, legacy.id]).size, cachedPdfSha256: createHash('sha256').update(beforeFailure).digest('hex'), retainedNotes: 1 }), contentType: 'application/json' })
  expect(errors).toEqual([])
})
