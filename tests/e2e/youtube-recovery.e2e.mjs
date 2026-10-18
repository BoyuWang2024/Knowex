/** Deterministic YouTube failure/recovery at the iframe boundary. The real
 * renderer, controls and persistence run; only the external player is replaced. */
import { test, expect } from './fixtures.mjs'
import { openVideoWorkspace } from './video-fixture.mjs'

async function openControlledPlayer(knowex, english = false) {
  const { page, app } = knowex
  await openVideoWorkspace(knowex)
  if (english) {
    await page.evaluate(async () => {
      const preferences = await window.knowex.preferences.get()
      await window.knowex.preferences.save({ ...preferences, appearance: { ...preferences.appearance, theme: 'dark' } })
      await window.knowex.language.set('en-US')
    })
    await page.reload()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
    await page.getByRole('tab', { name: 'Video', exact: true }).click()
  }
  await page.route('https://www.youtube.com/embed/**', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><html><body>Controlled YouTube player</body></html>'
  }))
  await page.getByRole('textbox', { name: english ? 'Bilibili / YouTube URL' : 'Bilibili / YouTube 链接' }).fill('https://www.youtube.com/watch?v=M7lc1UVf-VE')
  await page.getByRole('button', { name: english ? 'Open Video' : '打开视频', exact: true }).click()
  await expect(page.locator('.video-stage iframe')).toBeVisible()
  await expect(page.frameLocator('.video-stage iframe').locator('body')).toContainText('Controlled YouTube player')
  return {
    send: async data => {
      const frame = page.frames().find(item => item.url().startsWith('https://www.youtube.com/embed/'))
      const probe = crypto.randomUUID()
      await page.evaluate(probe => {
        window.playerProbe = new Promise(resolve => {
          const received = event => {
            let message
            try { message = JSON.parse(event.data) } catch { return }
            if (message.probe !== probe) return
            window.removeEventListener('message', received)
            requestAnimationFrame(() => requestAnimationFrame(resolve))
          }
          window.addEventListener('message', received)
        })
      }, probe)
      // A file: parent has an opaque origin; production receives only messages
      // from this actual allowlisted frame, with no synthetic source override.
      await frame.evaluate(data => parent.postMessage(JSON.stringify(data), '*'), { ...data, probe })
      // Wait for delivery and React's commit, so a disabled-button assertion
      // cannot pass against the state from before this message was processed.
      await page.evaluate(() => window.playerProbe)
    }
  }
}

test('late YouTube readiness removes a stale loading timeout', async ({ knowex }) => {
  const { page } = knowex
  const player = await openControlledPlayer(knowex)
  await expect(page.locator('.video-player-state.error')).toContainText('加载较慢', { timeout: 25000 })
  await player.send({ event: 'onReady' })
  await expect(page.getByRole('button', { name: '播放视频', exact: true })).toBeEnabled()
  await expect(page.locator('.video-player-state.error')).toHaveCount(0)
  expect(knowex.errors).toEqual([])
})

test('an unstarted player update cannot erase a YouTube failure or enable capture', async ({ knowex }) => {
  const { page } = knowex
  const player = await openControlledPlayer(knowex)
  await player.send({ event: 'onReady' })
  await player.send({ event: 'onError', info: 150 })
  await expect(page.getByRole('button', { name: '截取画面', exact: true })).toBeDisabled()
  await player.send({ event: 'onReady' })
  for (const playerState of [-1, 0, 2, 3, 5]) {
    await player.send({ event: 'infoDelivery', info: { playerState, currentTime: 0 } })
    await expect(page.locator('.video-player-state.error')).toContainText('不允许嵌入')
    await expect(page.getByRole('button', { name: '截取画面', exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: '播放视频', exact: true })).toBeDisabled()
  }
  await player.send({ event: 'infoDelivery', info: { playerState: 1, currentTime: 2 } })
  await expect(page.getByRole('button', { name: '截取画面', exact: true })).toBeEnabled()
  await expect(page.locator('.video-player-state.error')).toHaveCount(0)
  expect(knowex.errors).toEqual([])
})

test('YouTube retry keeps the current timestamp and recovers without replacing the video record', async ({ knowex }, testInfo) => {
  const { page } = knowex
  const player = await openControlledPlayer(knowex, true)
  await player.send({ event: 'onReady' })
  await player.send({ event: 'infoDelivery', info: { playerState: 1, currentTime: 61.5 } })
  await expect(page.getByRole('spinbutton', { name: 'Timestamp (seconds)' })).toHaveValue('61')
  await page.getByRole('button', { name: 'Save timestamp', exact: true }).click()
  const before = await page.evaluate(() => window.knowex.video.list())
  await player.send({ event: 'onError', info: 5 })
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  await retry.focus()
  await expect(retry).toBeInViewport()
  await page.screenshot({ path: testInfo.outputPath('youtube-retry-dark-en.png') })
  await page.keyboard.press('Enter')
  await expect(page.locator('.video-stage iframe')).toHaveAttribute('src', /[?&]start=61(?:&|$)/)
  await expect(page.frameLocator('.video-stage iframe').locator('body')).toContainText('Controlled YouTube player')
  await player.send({ event: 'onReady' })
  await expect(page.getByRole('button', { name: 'Play video', exact: true })).toBeEnabled()
  await expect(page.locator('.video-player-state.error')).toHaveCount(0)
  const after = await page.evaluate(() => window.knowex.video.list())
  expect(after).toHaveLength(1)
  expect(after[0].id).toBe(before[0].id)
  expect(after[0].lastPositionSeconds).toBe(61)
  expect(knowex.errors).toEqual([])
})

test('explicitly reopening the same YouTube video replaces a stalled iframe and keeps saved progress', async ({ knowex }) => {
  const { page } = knowex
  const player = await openControlledPlayer(knowex)
  await player.send({ event: 'onReady' })
  await player.send({ event: 'infoDelivery', info: { playerState: 1, currentTime: 37 } })
  await page.getByRole('button', { name: '保存时间点', exact: true }).click()
  const before = await page.evaluate(() => window.knowex.video.list())
  await player.send({ event: 'onError', info: 5 })
  const stalled = page.frames().find(item => item.url().startsWith('https://www.youtube.com/embed/'))
  await page.locator('.video-recent-card').click()
  await expect.poll(() => stalled.isDetached()).toBe(true)
  await expect(page.locator('.video-stage iframe')).toHaveAttribute('src', /[?&]start=37(?:&|$)/)
  await expect(page.frameLocator('.video-stage iframe').locator('body')).toContainText('Controlled YouTube player')
  await player.send({ event: 'onReady' })
  await expect(page.getByRole('button', { name: '播放视频', exact: true })).toBeEnabled()
  await expect(page.locator('.video-player-state.error')).toHaveCount(0)
  const after = await page.evaluate(() => window.knowex.video.list())
  expect(after).toHaveLength(1)
  expect(after[0].id).toBe(before[0].id)
  expect(after[0].lastPositionSeconds).toBe(37)
  expect(knowex.errors).toEqual([])
})
