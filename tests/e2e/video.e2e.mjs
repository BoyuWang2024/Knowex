/** Real local playback and evidence regression. Fixtures are generated in the
 * isolated renderer, native pickers choose only owned files, IPC stays real. */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'

export async function openVideoWorkspace({ page, app, workspace }) {
  await finishOnboarding(page)
  await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  await page.getByRole('tab', { name: '视频', exact: true }).click()
}

async function makeLocalVideo(page, path) {
  const encoded = await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#ed2020'; ctx.fillRect(0, 0, 320, 180)
    const stream = canvas.captureStream(15)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
    const chunks = []; recorder.ondataavailable = e => chunks.push(e.data)
    const done = new Promise(resolve => { recorder.onstop = resolve })
    recorder.start()
    const timer = setInterval(() => { ctx.fillRect(0, 0, 320, 180) }, 50)
    await new Promise(resolve => setTimeout(resolve, 2500))
    recorder.stop(); await done; clearInterval(timer); stream.getTracks().forEach(track => track.stop())
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer())
    return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
  })
  await writeFile(path, Buffer.from(encoded, 'base64'))
}

test('local video plays, seeks, captures a clean ROI and reopens its saved position', async ({ knowex }, testInfo) => {
  const { page, app, root } = knowex
  await openVideoWorkspace(knowex)
  const path = join(root, '本地演示.webm'); await makeLocalVideo(page, path)
  await choosePath(app, path)
  await page.getByRole('button', { name: '打开本地视频', exact: true }).click()
  const player = page.locator('.video-stage video')
  await expect(player).toBeVisible()
  await expect.poll(() => player.evaluate(video => video.readyState)).toBeGreaterThanOrEqual(2)
  await page.getByRole('button', { name: '播放视频', exact: true }).click()
  await expect.poll(() => player.evaluate(video => video.currentTime)).toBeGreaterThan(.1)
  await page.getByRole('button', { name: '暂停视频', exact: true }).click()
  await expect.poll(() => player.evaluate(video => video.paused)).toBe(true)
  await page.getByRole('spinbutton', { name: '时间点（秒）' }).fill('1')
  await page.getByRole('button', { name: '保存时间点', exact: true }).click()
  await expect.poll(() => player.evaluate(video => Math.abs(video.currentTime - 1))).toBeLessThan(.15)
  await page.getByRole('button', { name: '区域', exact: true }).click()
  const stage = await page.locator('.video-stage').boundingBox()
  await page.mouse.move(stage.x + stage.width * .25, stage.y + stage.height * .25)
  await page.mouse.down(); await page.mouse.move(stage.x + stage.width * .75, stage.y + stage.height * .75, { steps: 5 }); await page.mouse.up()
  await expect(page.locator('.video-roi-box')).toBeVisible()
  await page.getByRole('button', { name: '截取画面', exact: true }).click()
  await expect(page.locator('.video-capture-preview img')).toBeVisible()
  const pixels = await page.locator('.video-capture-preview img').evaluate(async img => {
    await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0)
    return [[3,3], [c.width - 4, c.height - 4], [c.width / 2, c.height / 2]].map(([x,y]) => [...ctx.getImageData(x,y,1,1).data])
  })
  for (const [r,g,b] of pixels) { expect(r).toBeGreaterThan(210); expect(g).toBeLessThan(60); expect(b).toBeLessThan(60) }
  const [saved] = await page.evaluate(() => window.knowex.video.list())
  expect(saved.platform).toBe('local'); expect(saved.lastPositionSeconds).toBe(1)
  await page.reload(); await page.locator('.app-shell').waitFor()
  await page.getByRole('tab', { name: '视频', exact: true }).click()
  await page.locator('.video-recent-card').click()
  await expect.poll(() => page.locator('.video-stage video').evaluate(video => Math.abs(video.currentTime - 1))).toBeLessThan(.15)
  await page.screenshot({ path: testInfo.outputPath('local-video.png') })
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: '外观' }) }).click()
  await page.getByRole('combobox', { name: '界面主题', exact: true }).selectOption('dark')
  await page.locator('.settings-pane-actions .primary').click()
  await expect(page.locator('.settings-saved')).toBeVisible()
  await page.keyboard.press('Escape')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
  await page.evaluate(() => window.knowex.language.set('en-US'))
  await expect(page.getByRole('button', { name: 'Open local video', exact: true })).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Timestamp (seconds)' }).fill('1')
  await page.keyboard.press('Enter')
  // Wait for theme transitions, not an arbitrary sleep or intermediate colors.
  await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))))
  const samples = await textContrasts(page.locator('.video-viewer'), '.video-time-control input, .video-controls .button')
  for (const sample of samples) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: testInfo.outputPath('local-video-dark-en-980.png') })
  expect(knowex.errors).toEqual([])
})

test('Bilibili parts use the official player and invalid links remain editable', async ({ knowex }, testInfo) => {
  const { page } = knowex
  await openVideoWorkspace(knowex)
  // Deterministic embed transport test, not a claim of live Bilibili availability.
  await page.route('https://player.bilibili.com/**', route => route.fulfill({ contentType: 'text/html', body: '<html><body>Fixture player</body></html>' }))
  const input = page.getByRole('textbox', { name: 'Bilibili / YouTube 链接' })
  await input.fill('https://evil.test/video/123')
  await page.getByRole('button', { name: '打开视频', exact: true }).click()
  await expect(page.locator('.toast.error')).toBeVisible(); await expect(input).toHaveValue('https://evil.test/video/123')
  await input.fill('https://www.bilibili.com/video/BV1wP4m1x7DQ?p=2&t=42')
  await page.getByRole('button', { name: '打开视频', exact: true }).click()
  await expect(page.locator('.video-stage iframe')).toHaveAttribute('src', /player\.bilibili\.com\/player.html\?.*p=2.*t=42/)
  await expect(page.getByRole('spinbutton', { name: '时间点（秒）' })).toHaveValue('42')
  await expect(page.locator('.video-platform-hint')).toContainText('Bilibili')
  expect((await page.evaluate(() => window.knowex.video.list()))[0].platform).toBe('bilibili')
  await page.screenshot({ path: testInfo.outputPath('bilibili-player.png') })
  expect(knowex.errors).toEqual([])
})
