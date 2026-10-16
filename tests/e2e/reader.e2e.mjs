/** Real PDF reader regressions for resizing during capture and transient overlay
 * lifecycle. Saved evidence outlines belong only to the selected note view;
 * all notes and screenshots are persisted in the fixture workspace. */
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'
import { textContrasts } from './visual-checks.mjs'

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

test('a fit command supersedes wheel preview and commit in both languages', async ({ knowex }) => {
  const { page, app, root } = knowex
  await openPdf(knowex)
  const percent = page.locator('.zoom-value')
  const original = await percent.textContent()
  // Dispatch and choose fit in one turn, before the 170ms wheel debounce can
  // commit. This models a quick user correction without relying on CPU speed.
  await page.evaluate(() => {
    const reader = document.querySelector('.reader-scroll')
    const bounds = reader.getBoundingClientRect()
    reader.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -200, clientX: bounds.x + 120, clientY: bounds.y + 100, bubbles: true, cancelable: true }))
    document.querySelector('.reader-controls button[title="自动适应可用宽度"]').click()
  })
  await expect(percent).toHaveText(original)
  await page.waitForTimeout(240)
  await expect(percent).toHaveText(original)
  await expect(page.getByTitle('自动适应可用宽度', { exact: true })).toHaveClass(/active/)
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await expect(page.getByTitle('Automatically fit available width', { exact: true })).toBeVisible()
  const preview = await page.evaluate(async () => {
    const reader = document.querySelector('.reader-scroll'), bounds = reader.getBoundingClientRect()
    const normalTimeout = window.setTimeout
    // Give rendering a deterministic preview window; only the wheel debounce
    // is stretched, and all original browser functions are restored immediately.
    window.setTimeout = (callback, delay, ...args) => normalTimeout(callback, delay === 170 ? 750 : delay, ...args)
    try {
      reader.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -200, clientX: bounds.x + 120, clientY: bounds.y + 100, bubbles: true, cancelable: true }))
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const preview = document.querySelector('.zoom-value').textContent
      document.querySelector('.reader-controls button[title="Automatically fit available width"]').click()
      return preview
    } finally { window.setTimeout = normalTimeout }
  })
  expect(preview).not.toBe(original)
  await expect(percent).toHaveText(original)
  await page.waitForTimeout(800)
  await expect(percent).toHaveText(original)
  const second = join(root, 'second-zoom-fixture.pdf')
  await writeSamplePdf(second)
  await choosePath(app, second)
  await page.getByRole('button', { name: 'Open File', exact: true }).first().click()
  await expect(page.locator('.document-tabs')).toContainText('second-zoom-fixture')
  await expect(page.locator('.reader-loading')).toHaveCount(0)
  await expect(page.locator('.textLayer').first()).toContainText('Knowex test document')
  await expect(page.getByTitle('Automatically fit available width', { exact: true })).toHaveClass(/active/)
  expect(knowex.errors).toEqual([])
})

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

test('cancelled capture never reappears and saving replaces the draft with a selected-note outline', async ({ knowex }) => {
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
  await expect(page.locator('.snapshot-selection-box')).toHaveCount(1)
  expect(await page.evaluate(async () => {
    const [document] = await window.knowex.document.list()
    return (await window.knowex.region.list(document.id)).length
  })).toBe(1)
  expect(knowex.errors).toEqual([])
})

test('saved screenshot outlines appear only for the selected note and stay hidden while reading', async ({ knowex }, testInfo) => {
  const { page, app } = knowex
  await openPdf(knowex)
  await selectRegion(page)
  await page.locator('.capture-actions .primary').click()
  await expect(page.locator('.capture-selection')).toHaveCount(0)
  const saved = await page.evaluate(async () => {
    const [document] = await window.knowex.document.list()
    return (await window.knowex.region.list(document.id))[0]
  })
  const outlines = page.locator('.snapshot-note-marker, .snapshot-selection-box, .markup-selection-box, .region-marker')
  await page.locator('.workspace-tabs').getByRole('button', { name: '阅读 / 观看', exact: true }).click()
  await expect(outlines).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  await expect(outlines).toHaveCount(0)
  for (const language of ['zh-CN', 'en-US']) {
    await page.evaluate(language => window.knowex.language.set(language), language)
    const notes = language === 'en-US' ? 'Notes' : '笔记'
    const read = language === 'en-US' ? 'Read / watch' : '阅读 / 观看'
    await page.locator('.workspace-tabs').getByRole('button', { name: notes, exact: true }).click()
    // A saved selection may be restored; returning to the list must clear it.
    if (await page.locator('.editor-back').isVisible()) await page.locator('.editor-back').click()
    await expect(outlines).toHaveCount(0)
    await page.locator('.saved-region-card').first().focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.snapshot-selection-box')).toHaveCount(1)
    const position = await page.locator('.snapshot-selection-box').evaluate(node => ({ left: parseFloat(node.style.left) / 100, top: parseFloat(node.style.top) / 100, width: parseFloat(node.style.width) / 100, height: parseFloat(node.style.height) / 100 }))
    expect(position.left).toBeCloseTo(saved.asset.anchor.rect.x, 5)
    expect(position.top).toBeCloseTo(saved.asset.anchor.rect.y, 5)
    expect(position.width).toBeCloseTo(saved.asset.anchor.rect.width, 5)
    expect(position.height).toBeCloseTo(saved.asset.anchor.rect.height, 5)
    await page.screenshot({ path: testInfo.outputPath(`selected-note-${language}.png`) })
    await page.locator('.workspace-tabs').getByRole('button', { name: read, exact: true }).click()
    await expect(outlines).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath(`unobstructed-reader-${language}.png`) })
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  await page.evaluate(async () => { const p = await window.knowex.preferences.get(); await window.knowex.preferences.save({ ...p, appearance: { ...p.appearance, theme: 'dark' } }) })
  await page.reload()
  await expect(outlines).toHaveCount(0)
  await page.locator('.workspace-tabs').getByRole('button', { name: 'Notes', exact: true }).click()
  await expect(page.locator('.snapshot-selection-box')).toHaveCount(1)
  await page.locator('.editor-back').click()
  await expect(outlines).toHaveCount(0)
  expect(knowex.errors).toEqual([])
})

test('dark reader and screenshot note controls remain readable', async ({ knowex }, testInfo) => {
  const { page } = knowex
  await openPdf(knowex)
  await selectRegion(page)
  await page.locator('.capture-actions .primary').click()
  await expect(page.locator('.snapshot-selection-box')).toHaveCount(1)
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '外观' }) }).click()
  await page.getByRole('combobox', { name: '界面主题', exact: true }).selectOption('dark')
  await page.locator('.settings-pane-actions .primary').click()
  await expect(page.locator('.settings-saved')).toBeVisible()
  await page.keyboard.press('Escape')
  // Wait for the theme transition before sampling or taking the visual baseline.
  await expect(page.locator('.memory-entry.button')).toHaveCSS('background-color', 'rgb(25, 31, 48)')
  const samples = await textContrasts(page.locator('.app-shell'), '.page-control input, .page-control span, .region-editor .field > span, .region-editor .field input, .region-editor .field textarea, .region-source')
  expect(samples.length).toBeGreaterThan(3)
  for (const sample of samples) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('dark-reader-note.png') })
  expect(knowex.errors).toEqual([])
})

test('separating and merging the notes window retains edits and text shortcuts', async ({ knowex }, testInfo) => {
  const { app, page } = knowex
  await openPdf(knowex)
  await selectRegion(page)
  await page.locator('.capture-actions .primary').click()
  const notes = page.locator('.region-editor textarea').first()
  await notes.fill('窗口切换前的笔记草稿。')
  const childReady = app.waitForEvent('window')
  await page.getByRole('button', { name: '独立窗口', exact: true }).click()
  const child = await childReady
  const detachedNotes = child.locator('.region-editor textarea').first()
  await expect(detachedNotes).toHaveValue('窗口切换前的笔记草稿。')
  expect(await child.evaluate(() => typeof window.knowex)).toBe('undefined')
  await detachedNotes.focus()
  await child.keyboard.press('Control+A')
  await child.keyboard.insertText('独立窗口中的完整笔记。')
  await expect(detachedNotes).toHaveValue('独立窗口中的完整笔记。')
  await child.screenshot({ path: testInfo.outputPath('detached-note.png') })
  await child.getByRole('button', { name: '合并回主窗口', exact: true }).click()
  await expect(notes).toHaveValue('独立窗口中的完整笔记。')
  await expect.poll(async () => page.evaluate(async () => {
    const [document] = await window.knowex.document.list()
    return (await window.knowex.region.list(document.id))[0]?.note.annotation
  })).toBe('独立窗口中的完整笔记。')
  expect(knowex.errors).toEqual([])
})
