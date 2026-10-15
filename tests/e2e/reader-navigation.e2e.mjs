/** Actual PDF.js navigation against an owned three-page PDF with integer
 * bookmark destinations. All files and preferences use the isolated profile. */
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'
import { textContrasts } from './visual-checks.mjs'

test('reader bookmarks, search, clearing and keyboard navigation work in a dark bilingual window', async ({ knowex }, testInfo) => {
  const { app, page, root, workspace } = knowex
  await finishOnboarding(page); await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  const path = join(root, 'navigation.pdf'); await writeSamplePdf(path, 3, { outline: true }); await choosePath(app, path)
  await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
  await expect(page.locator('.reader-loading')).toHaveCount(0)
  await page.getByTitle('显示或隐藏阅读导航', { exact: true }).click()
  const navigator = page.locator('.reader-navigator')
  await navigator.getByRole('tab', { name: '文档目录', exact: true }).click()
  await navigator.getByRole('button', { name: /Last page/ }).click()
  await expect(page.locator('.page-control input')).toHaveValue('3')
  await navigator.getByRole('button', { name: /First page/ }).click()
  await expect(page.locator('.page-control input')).toHaveValue('1')
  await navigator.getByRole('tab', { name: '搜索文档', exact: true }).click()
  const input = navigator.getByRole('textbox')
  await input.fill('evidence'); await input.press('Enter')
  const results = navigator.locator('.navigator-search .navigator-list button')
  await expect(results).toHaveCount(3)
  await results.nth(1).click(); await expect(page.locator('.page-control input')).toHaveValue('2')
  await input.fill('xqzjvxqzjvxqzjvxqzjv'); await input.press('Enter')
  await expect(navigator.getByRole('status')).toHaveText('未找到匹配内容。')
  await input.fill(''); await expect(results).toHaveCount(0)
  await expect(navigator.getByRole('status')).toHaveCount(0)
  const searchTab = navigator.getByRole('tab', { name: '搜索文档', exact: true })
  await searchTab.focus(); await page.keyboard.press('ArrowLeft')
  await expect(navigator.getByRole('tab', { name: '文档目录', exact: true })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Home')
  await expect(navigator.locator('.page-thumbnail')).toHaveCount(3)
  await page.evaluate(async () => {
    const settings = await window.knowex.preferences.get()
    await window.knowex.preferences.save({ ...settings, appearance: { ...settings.appearance, theme: 'dark' } })
    await window.knowex.language.set('en-US')
  })
  await page.reload(); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  await expect(page.locator('.reader-loading')).toHaveCount(0)
  await page.getByTitle('Show or hide reader navigation', { exact: true }).click()
  await navigator.getByRole('tab', { name: 'Search document', exact: true }).click()
  await input.fill('Synthetic'); await input.press('Enter'); await expect(results).toHaveCount(3)
  for (const sample of await textContrasts(navigator, 'input, strong, small, mark')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('reader-navigation-dark-en.png') })
  expect(knowex.errors).toEqual([])
})
