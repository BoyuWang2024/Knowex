/** Real Electron fixture owns its temporary profile/workspace and process.
 * Teardown removes database copies after closing Electron; only an explicit
 * debugging opt-in retains them. User profiles and source documents stay outside. */
import { _electron as electron, test as base, expect } from '@playwright/test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { resolve, join, dirname, basename } from 'node:path'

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
    let app, page
    const errors = []
    try {
      app = await electron.launch({ args: [resolve('tests/e2e/bootstrap.mjs')], env, timeout: 30_000 })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await page.locator('.app-shell').waitFor()
      await use({ app, page, root, workspace, errors })
    } finally {
      try {
        await page?.screenshot({ path: testInfo.outputPath('final.png') }).catch(() => {})
        await writeFile(testInfo.outputPath('renderer-errors.json'), JSON.stringify(errors, null, 2))
      } finally {
        try { await app?.close() }
        finally {
          // PGLite creates many small files per isolated profile. Keeping every
          // run silently grew the checkout by tens of GB. Never delete a parent.
          if (process.env.KNOWEX_KEEP_TEST_DATA !== '1') {
            if (dirname(root) !== parent || !basename(root).startsWith('run-')) throw new Error('Refusing unexpected test cleanup path')
            await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
          }
        }
      }
    }
  }
})
export { expect }

/** Exercise the visible manual fallback rather than bypassing a model selector. */
export async function chooseModel(scope, model) {
  await scope.getByRole('combobox', { name: '模型', exact: true }).selectOption('__custom__')
  await scope.getByRole('textbox', { name: '自定义模型 ID', exact: true }).fill(model)
}

export async function choosePath(app, filePath) {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, filePath)
}

export async function finishOnboarding(page) {
  await page.locator('.onboarding-close').click()
  await expect(page.locator('.onboarding-dialog')).toHaveCount(0)
}
