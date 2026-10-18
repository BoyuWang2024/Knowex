/** Live player diagnostics use public demo videos or an explicitly supplied
 * YouTube URL, with no API keys or profile reuse. Network/player failures are
 * reported, never silently counted as passes; production URL validation applies. */
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
test('live YouTube and Bilibili embeds report their actual playback state', async ({ knowex }, testInfo) => {
  const { page, app, workspace } = knowex
  await finishOnboarding(page); await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  await page.getByRole('tab', { name: '视频', exact: true }).click()
  const input = page.getByRole('textbox', { name: 'Bilibili / YouTube 链接' })
  const outcomes = []
  for (const [name, url] of [['youtube', process.env.KNOWEX_TEST_YOUTUBE_URL || 'https://www.youtube.com/watch?v=M7lc1UVf-VE'], ['bilibili', 'https://www.bilibili.com/video/av170001']]) {
    const errors = []
    const failed = request => errors.push({ url: request.url().split('?')[0], error: request.failure()?.errorText })
    page.on('requestfailed', failed)
    await input.fill(url); await page.getByRole('button', { name: '打开视频', exact: true }).click()
    await expect(page.locator('.video-stage iframe')).toBeVisible()
    await page.waitForTimeout(8000)
    const frame = page.frames().find(frame => frame.url().includes(name === 'youtube' ? '/embed/' : 'player.bilibili.com'))
    let playbackError = ''
    let mediaState
    try {
      const media = frame.locator('video, bwp-video').first()
      await media.waitFor({ state: 'attached', timeout: 15000 })
      if (name === 'youtube') {
        await media.evaluate(video => { video.muted = true })
        await page.getByRole('button', { name: '播放视频', exact: true }).click()
      } else await media.evaluate(async video => {
        video.muted = true
        await Promise.race([video.play(), new Promise((_, reject) => setTimeout(() => reject(new Error('Media play did not start within 10 seconds')), 10000))])
      })
      await expect.poll(() => media.evaluate(video => video.currentTime), { timeout: 20000 }).toBeGreaterThan(.5)
      mediaState = await media.evaluate(video => ({ time: video.currentTime, ready: video.readyState, paused: video.paused, width: video.videoWidth, height: video.videoHeight, error: video.error?.message }))
      await media.evaluate(video => video.pause())
    } catch (error) { playbackError = error.message }
    const body = frame ? (await frame.locator('body').innerText().catch(() => '')).slice(0, 1200) : ''
    const state = await page.locator('.video-stage').getAttribute('data-player-status')
    outcomes.push({ name, state, body, mediaState, playbackError, errors })
    console.log('Live result:', name, JSON.stringify(outcomes.at(-1)))
    await page.screenshot({ path: testInfo.outputPath(name + '-live.png') })
    page.off('requestfailed', failed)
  }
  await testInfo.attach('live-playback', { body: JSON.stringify(outcomes, null, 2), contentType: 'application/json' })
  console.log(JSON.stringify(outcomes, null, 2))
  // Ad/analytics failures are preserved in diagnostics; actual media progression
  // is the success criterion, not merely an iframe load or every network request.
  for (const outcome of outcomes) { expect.soft(outcome.playbackError).toBe(''); expect.soft(outcome.mediaState?.time).toBeGreaterThan(.5) }
})
