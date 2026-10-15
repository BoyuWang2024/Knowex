/** Synthetic local video fixtures for real Electron workflows; no user media is read. */
import { writeFile } from 'node:fs/promises'
import { choosePath, finishOnboarding } from './fixtures.mjs'
export async function openVideoWorkspace({ page, app, workspace }) {
  await finishOnboarding(page); await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  await page.getByRole('tab', { name: '视频', exact: true }).click()
}
export async function makeLocalVideo(page, path) {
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
