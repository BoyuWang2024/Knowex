/** Real PDF reader regressions for resizing during capture and transient overlay
 * lifecycle. All notes and screenshots are persisted in the fixture workspace. */
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'

async function openPdf({ page, app, root, workspace }) {
  await finishOnboarding(page)
  await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  await expect(page.getByRole('button', { name: '打开文件', exact: true }).first()).toBeVisible()
  const path = join(root, 'sample.pdf')
  await writeSamplePdf(path)
  await choosePath(app, path)
  await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  await expect(page.locator('.reader-loading')).toHaveCount(0)
}

async function selectRegion(page) {
  await page.locator('.capture-button').click()
  const stage = await page.locator('.page-stage').first().boundingBox()
  await page.mouse.move(stage.x + stage.width * .60, stage.y + stage.height * .14)
  await page.mouse.down()
  await page.mouse.move(stage.x + stage.width * .85, stage.y + stage.height * .22, { steps: 8 })
  await page.mouse.up()
  await expect(page.locator('.capture-selection')).toBeVisible()
}

async function relativeSelection(page) {
  return page.locator('.capture-selection').evaluate(element => {
    const box = element.getBoundingClientRect()
    const parent = element.closest('.page-stage').getBoundingClientRect()
    return { x: (box.x - parent.x) / parent.width, y: (box.y - parent.y) / parent.height, width: box.width / parent.width, height: box.height / parent.height }
  })
}

test('opening notes preserves the capture in document coordinates', async ({ knowex }, testInfo) => {
  await openPdf(knowex)
  await selectRegion(knowex.page)
  const before = await relativeSelection(knowex.page)
  await knowex.page.locator('.workspace-tabs').getByRole('button', { name: '笔记', exact: true }).click()
  await expect(knowex.page.locator('.workspace-split')).toBeVisible()
  await expect(knowex.page.locator('.reader-loading')).toHaveCount(0)
  await expect.poll(async () => Math.abs((await relativeSelection(knowex.page)).x - before.x)).toBeLessThan(.005)
  const after = await relativeSelection(knowex.page)
  expect(after.width).toBeCloseTo(before.width, 2)
  expect(after.y).toBeCloseTo(before.y, 2)
  const saveActions = await knowex.page.locator('.capture-actions').boundingBox()
  const quickActions = await knowex.page.locator('.capture-quick-actions').boundingBox()
  expect(quickActions.y).toBeGreaterThanOrEqual(saveActions.y + saveActions.height)
  await knowex.page.screenshot({ path: testInfo.outputPath('capture-with-notes.png') })
  expect(knowex.errors).toEqual([])
})

test('cancelled capture never reappears and saved screenshots leave no full selection box', async ({ knowex }) => {
  const { page } = knowex
  await openPdf(knowex)
  await selectRegion(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('.capture-selection')).toHaveCount(0)
  await page.locator('.capture-button').click()
  await expect(page.locator('.capture-selection')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await selectRegion(page)
  await page.locator('.capture-actions .primary').click()
  await expect(page.locator('.capture-selection')).toHaveCount(0)
  await expect(page.locator('.region-marker')).toHaveCount(0)
  await expect(page.locator('.snapshot-note-marker')).toHaveCount(1)
  expect(await page.evaluate(async () => {
    const [document] = await window.knowex.document.list()
    return (await window.knowex.region.list(document.id)).length
  })).toBe(1)
  expect(knowex.errors).toEqual([])
})
