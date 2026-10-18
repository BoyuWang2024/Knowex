/** Test-only Electron entry: production main/preload/renderer run unchanged,
 * but all settings, encrypted test keys and browser state stay in a fresh root.
 * Hardware acceleration is opt-in for live checks of normal desktop behavior. */
import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

if (!process.env.KNOWEX_TEST_USER_DATA) throw new Error('An isolated test data directory is required.')
const root = resolve(process.env.KNOWEX_TEST_USER_DATA)
mkdirSync(root, { recursive: true })
app.setPath('userData', root)
app.setPath('sessionData', root)
if (process.env.KNOWEX_TEST_GPU !== '1') app.disableHardwareAcceleration()
await import('../../out/main/index.js')
