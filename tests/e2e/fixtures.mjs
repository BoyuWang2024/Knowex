/** Real Electron test fixture. It owns only its temporary profile/workspace and
 * closes its own process; user profiles and existing workspaces are never read. */
import { _electron as electron, test as base, expect } from '@playwright/test'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'

export const test = base.extend({
  knowex: async ({}, use, testInfo) => {
    const parent = resolve('.cache/e2e')
    await mkdir(parent, { recursive: true })
    const root = await mkdtemp(join(parent, 'run-'))
    const workspace = join(root, 'workspace')
    await mkdir(workspace)
    const env = { ...process.env, KNOWEX_TEST_USER_DATA: join(root, 'profile') }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.KNOWEX_SMOKE_TEST
    delete env.ELECTRON_RENDERER_URL
    const app = await electron.launch({ args: [resolve('tests/e2e/bootstrap.mjs')], env, timeout: 30_000 })
    const errors = []
    const page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message))
    await page.locator('.app-shell').waitFor()
    try {
      await use({ app, page, root, workspace, errors })
    } finally {
      await page.screenshot({ path: testInfo.outputPath('final.png') }).catch(() => {})
      await writeFile(testInfo.outputPath('renderer-errors.json'), JSON.stringify(errors, null, 2))
      await app.close()
    }
  }
})
export { expect }

export async function choosePath(app, filePath) {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, filePath)
}

export async function finishOnboarding(page) {
  await page.locator('.onboarding-close').click()
  await expect(page.locator('.onboarding-dialog')).toHaveCount(0)
}
