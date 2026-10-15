/** Integrated desktop navigation uses real menu templates and IPC. The popup
 * test replaces only the native OS popup surface to invoke its actual action. */
import { test, expect, finishOnboarding } from './fixtures.mjs'

test('four menus and workspace views share one header in Chinese and English', async ({ knowex }, testInfo) => {
  const { app, page, errors } = knowex
  await finishOnboarding(page)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  for (const [language, labels] of [['zh-CN', ['文件', '窗口', '工具', '帮助']], ['en-US', ['File', 'Window', 'Tools', 'Help']]]) {
    if (language === 'en-US') await page.evaluate(() => window.knowex.language.set('en-US'))
    const menu = page.locator('.application-menu')
    await expect(menu.getByRole('button')).toHaveText(labels)
    await expect(page.locator('.topbar .workspace-tabs button')).toHaveCount(4)
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMenuBarVisible())).toBe(false)
    const native = await app.evaluate(({ Menu }) => {
      const menu = Menu.getApplicationMenu()
      return { top: menu.items.map(item => item.label), help: menu.getMenuItemById('help').submenu.items.map(item => item.label) }
    })
    expect(native.top).toEqual(labels)
    expect(native.help.join(' ')).not.toMatch(/如何使用开发者工具|Using Developer Tools/)
    const first = menu.getByRole('button').first()
    await first.focus()
    await page.keyboard.press('ArrowRight')
    await expect(menu.getByRole('button').nth(1)).toBeFocused()
    const layout = await page.locator('.topbar').evaluate(header => {
      const rect = header.getBoundingClientRect()
      return { bottom: rect.bottom, viewport: window.innerWidth, right: rect.right, overflow: header.scrollWidth > header.clientWidth + 1 }
    })
    expect(layout.overflow).toBe(false)
    expect(layout.bottom).toBeLessThan(145)
    await page.screenshot({ path: testInfo.outputPath(`navigation-${language}.png`) })
  }
  expect(errors).toEqual([])
})

test('menu toolbar dispatches an existing command through trusted IPC', async ({ knowex }) => {
  const { app, page } = knowex
  await finishOnboarding(page)
  await app.evaluate(({ Menu, BrowserWindow }) => {
    const parent = Menu.getApplicationMenu().getMenuItemById('tools')
    parent.submenu.popup = options => {
      globalThis.testMenuPopup = { x: options.x, y: options.y }
      const item = parent.submenu.items.find(item => item.label === '设置…')
      item.click(item, BrowserWindow.getAllWindows()[0])
      options.callback?.()
    }
  })
  await page.locator('.application-menu').getByRole('button', { name: '工具', exact: true }).click()
  await expect(page.locator('.settings-dialog')).toBeVisible()
  expect(await app.evaluate(() => globalThis.testMenuPopup)).toMatchObject({ x: expect.any(Number), y: expect.any(Number) })
  await expect(page.evaluate(() => window.knowex.menu.open({ group: 'edit', x: 0, y: 0 }))).rejects.toThrow()
})

test('the Window menu toggles the existing library pane', async ({ knowex }) => {
  const { app, page } = knowex
  await finishOnboarding(page)
  const toggle = () => app.evaluate(({ Menu, BrowserWindow }) => {
    const item = Menu.getApplicationMenu().getMenuItemById('window').submenu.items.find(item => item.label === '文献面板')
    item.click(item, BrowserWindow.getAllWindows()[0])
  })
  await toggle()
  await expect(page.getByRole('button', { name: '展开资料库', exact: true })).toBeVisible()
  await toggle()
  await expect(page.getByRole('button', { name: '收起资料库', exact: true })).toBeVisible()
})
