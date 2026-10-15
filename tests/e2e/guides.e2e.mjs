/** First-run and bundled help workflows in both languages, with native folder
 * picking isolated to fixture paths and production configuration persistence. */
import { test, expect, choosePath } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'
import { mkdir, rename, rmdir } from 'node:fs/promises'
import { join } from 'node:path'

for (const language of ['zh-CN', 'en-US']) test(`onboarding and user guide are usable with keyboard in ${language}`, async ({ knowex }, testInfo) => {
  const { app, page, workspace, errors } = knowex
  const en = language === 'en-US'
  await page.evaluate(async language => {
    await window.knowex.language.set(language)
    const preferences = await window.knowex.preferences.get()
    await window.knowex.preferences.save({ ...preferences, appearance: { ...preferences.appearance, theme: 'dark' } })
  }, language)
  await page.reload()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  const dialog = page.locator('.onboarding-dialog')
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true)
  for (let index = 0; index < 12; index++) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true)
  }
  const next = dialog.getByRole('button', { name: en ? 'Next' : '下一步', exact: true })
  await next.click()
  await expect(next).toBeDisabled()
  await choosePath(app, workspace)
  await dialog.getByRole('button', { name: en ? 'Choose Workspace' : '选择工作区', exact: true }).click()
  await expect(next).toBeEnabled()
  for (let step = 1; step <= 4; step++) {
    await page.screenshot({ path: testInfo.outputPath(`guide-step-${step}.png`) })
    expect(await dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
    const samples = await textContrasts(dialog, '.onboarding-page p, .onboarding-service small, .onboarding-privacy span')
    for (const sample of samples) expect(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
    const content = dialog.locator('.onboarding-page')
    if (await content.evaluate(node => node.scrollHeight > node.clientHeight + 1)) {
      await content.focus()
      await page.keyboard.press('End')
      await expect.poll(() => content.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
      await page.screenshot({ path: testInfo.outputPath(`guide-step-${step}-scrolled.png`) })
      await page.keyboard.press('Home')
    }
    if (step < 4) await next.click()
  }
  await dialog.getByRole('button', { name: en ? 'Open User Guide' : '打开用户指南', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const guide = page.locator('.markdown-preview')
  await expect(guide).toContainText('Codex CLI')
  await expect(guide).toContainText('Bilibili')
  await expect(guide).toContainText('YouTube')
  await expect(guide).toContainText('OCR')
  await expect(guide).not.toContainText(en ? 'Using Developer Tools' : '如何使用开发者工具')
  await page.screenshot({ path: testInfo.outputPath('user-guide.png') })
  expect((await page.evaluate(() => window.knowex.onboarding.get())).completed).toBe(true)
  await page.reload()
  await expect(page.locator('.onboarding-dialog')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('onboarding retains its step when configuration cannot be saved and can retry', async ({ knowex }) => {
  const { page, root } = knowex
  await expect(page.locator('.onboarding-dialog')).toBeVisible()
  const config = join(root, 'profile', 'config.json')
  const backup = config + '.guide-test-backup'
  await rename(config, backup)
  await mkdir(config)
  try {
    await page.locator('.onboarding-close').click()
    await expect(page.locator('.onboarding-error')).toContainText('无法保存引导状态')
    await expect(page.locator('.onboarding-dialog')).toBeVisible()
    await expect(page.locator('.onboarding-close')).toBeEnabled()
  } finally {
    await rmdir(config)
    await rename(backup, config)
  }
  await page.locator('.onboarding-close').click()
  await expect(page.locator('.onboarding-dialog')).toHaveCount(0)
  expect((await page.evaluate(() => window.knowex.onboarding.get())).completed).toBe(true)
  expect(knowex.errors).toEqual([])
})

test('About menu uses current version and explains local data and optional services', async ({ knowex }) => {
  const { app, page } = knowex
  await page.locator('.onboarding-close').click()
  for (const language of ['zh-CN', 'en-US']) {
    await page.evaluate(language => window.knowex.language.set(language), language)
    const about = await app.evaluate(async ({ app, dialog, Menu, BrowserWindow }) => {
      dialog.showMessageBox = async (_window, options) => { globalThis.knowexAbout = options; return { response: 0, checkboxChecked: false } }
      const item = Menu.getApplicationMenu().getMenuItemById('help').submenu.items.at(-1)
      item.click(item, BrowserWindow.getAllWindows()[0])
      return { ...globalThis.knowexAbout, version: app.getVersion() }
    })
    expect(about.message).toBe(`Knowex ${about.version}`)
    for (const word of ['Codex CLI', 'OCR', 'Bilibili', 'YouTube']) expect(about.detail).toContain(word)
    expect(about.detail).not.toMatch(/如何使用开发者工具|Using Developer Tools/)
    await page.evaluate(() => window.knowex.help.showAbout())
    const settingsAbout = await app.evaluate(() => globalThis.knowexAbout)
    expect(settingsAbout.detail).toBe(about.detail)
    expect(settingsAbout.title).toBe(about.title)
  }
  expect(knowex.errors).toEqual([])
})
