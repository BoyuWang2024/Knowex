/** Exercise the real startup curtain across delayed/error IPC and saved themes.
 * Only the read-only workspace receipt is delayed; settings and UI stay real. */
import { test, expect, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

async function holdStartup(app, page) {
  const workspace = await page.evaluate(() => window.knowex.workspace.get())
  await app.evaluate(({ ipcMain }, saved) => {
    let released = false
    const waiting = []
    globalThis.releaseStartup = () => {
      released = true
      waiting.splice(0).forEach(resolve => resolve(saved))
    }
    ipcMain.removeHandler('workspace:get')
    ipcMain.handle('workspace:get', () => released ? saved : new Promise(resolve => waiting.push(resolve)))
  }, workspace)
}

for (const theme of ['light', 'dark']) {
  test(`startup shows loading in ${theme}, then restores keyboard access without replay`, async ({ knowex }, testInfo) => {
    const { app, page, errors } = knowex
    await finishOnboarding(page)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const saved = await page.evaluate(async theme => {
      const current = await window.knowex.preferences.get()
      return window.knowex.preferences.save({ ...current, appearance: { ...current.appearance, theme } })
    }, theme)
    await holdStartup(app, page)
    await page.reload()
    const splash = page.getByTestId('startup-splash')
    await expect(splash).toBeVisible()
    await expect(splash.getByRole('status')).toContainText('正在打开')
    await expect(page.locator('.app-shell')).toHaveAttribute('inert', '')
    await expect(splash).toHaveCSS('background-color', theme === 'dark' ? 'rgb(12, 16, 28)' : 'rgb(237, 242, 251)')
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => Boolean(document.activeElement.closest('.app-shell')))).toBe(false)
    for (const sample of await textContrasts(splash, '.startup-title, .startup-status')) {
      expect(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
    }
    await expect(splash.locator('.startup-mark')).toHaveCSS('opacity', '1')
    const loader = splash.locator('.startup-track > span')
    const transform = await loader.evaluate(element => getComputedStyle(element).transform)
    await expect.poll(() => loader.evaluate(element => getComputedStyle(element).transform)).not.toBe(transform)
    await page.screenshot({ path: testInfo.outputPath(`startup-${theme}.png`) })
    await app.evaluate(() => globalThis.releaseStartup())
    await expect(splash).toHaveCount(0)
    await expect(page.locator('.app-shell')).not.toHaveAttribute('inert', '')
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => Boolean(document.activeElement.closest('.app-shell')))).toBe(true)
    await page.getByTitle('设置', { exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(splash).toHaveCount(0)
    expect(await page.evaluate(() => window.knowex.preferences.get())).toEqual(saved)
    expect(errors).toEqual([])
  })
}

test('reduced motion disables logo and loader motion and retains English loading status', async ({ knowex }) => {
  const { app, page } = knowex
  await finishOnboarding(page)
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await holdStartup(app, page)
  await page.reload()
  const splash = page.getByTestId('startup-splash')
  await expect(splash).toBeVisible()
  await expect(splash.getByRole('status')).toContainText('Opening')
  expect(await splash.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0)
  await app.evaluate(() => globalThis.releaseStartup())
  await expect(splash).toHaveCount(0)
  await expect(page.getByTitle('Settings', { exact: true })).toBeEnabled()
})

test('startup failure removes the curtain and exposes the original error and recovery controls', async ({ knowex }) => {
  const { app, page } = knowex
  await finishOnboarding(page)
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('workspace:get')
    ipcMain.handle('workspace:get', () => { throw new Error('Synthetic startup failure') })
  })
  await page.reload()
  await expect(page.getByTestId('startup-splash')).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('Synthetic startup failure')
  await page.getByTitle('设置', { exact: true }).click()
  await expect(page.getByRole('dialog', { name: '设置', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTitle('设置', { exact: true })).toBeFocused()
})
