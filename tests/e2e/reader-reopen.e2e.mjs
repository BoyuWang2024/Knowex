/** Real PDF reload regression. Reopening an active document must not let the
 * disposed PDF worker poison the replacement while notes change the layout. */
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'

async function retainPageFailure(page) {
  // Hold the actual page error callback across replacement. React's private
  // fiber key is used only here to deliver a late PDF failure deterministically,
  // without adding a test hook to production IPC.
  await page.locator('.page-stage').evaluate(stage => {
    let fiber = stage[Object.keys(stage).find(key => key.startsWith('__reactFiber$'))]
    while (fiber && !(fiber.memoizedProps?.document?.getPage && fiber.memoizedProps?.onError)) fiber = fiber.return
    if (!fiber) throw new Error('The real PDF page owner was not found')
    window.retiredReaderPage = { document: fiber.memoizedProps.document, fail: fiber.memoizedProps.onError }
  })
}

test('reopening the active PDF and immediately opening notes keeps the replacement readable', async ({ knowex }, testInfo) => {
  const { app, page, root, workspace } = knowex
  await finishOnboarding(page); await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  const file = join(root, 'reopen.pdf'); await writeSamplePdf(file); await choosePath(app, file)
  await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  await page.evaluate(async () => {
    const [document] = await window.knowex.document.list()
    await window.knowex.region.createMarkup({ documentId: document.id, kind: 'highlight', pageOrSlide: 1, rect: { x: .08, y: .05, width: .7, height: .05 }, zoomAtCapture: 1.15, color: 'yellow', selectedText: 'Synthetic reload evidence.' })
  })
  for (let attempt = 0; attempt < 3; attempt++) {
    await retainPageFailure(page)
    await page.locator('.document-item').filter({ hasText: 'reopen' }).click()
    await page.locator('.workspace-tabs').getByRole('button', { name: '笔记', exact: true }).click()
    if (attempt === 0) await page.locator('.saved-region-card').click()
    await page.locator('.workspace-tabs').getByRole('button', { name: '问答', exact: true }).click()
    await expect(page.locator('.textLayer')).toContainText('Knowex test document')
    await expect.poll(() => page.evaluate(() => window.retiredReaderPage.document.loadingTask.destroyed)).toBe(true)
    await page.evaluate(() => window.retiredReaderPage.fail())
    await expect(page.locator('.textLayer')).toContainText('Knowex test document')
    await expect(page.getByRole('heading', { name: '无法读取这份文献', exact: true })).toHaveCount(0)
    await page.locator('.workspace-tabs').getByRole('button', { name: '阅读 / 观看', exact: true }).click()
  }
  // A failure from the current live page must still be shown and retryable.
  await retainPageFailure(page)
  await page.evaluate(() => window.retiredReaderPage.fail())
  await expect(page.getByRole('heading', { name: '无法读取这份文献', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  await page.screenshot({ path: testInfo.outputPath('reopened-reader.png') })
  expect(knowex.errors).toEqual([])
})
