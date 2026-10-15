/** Memory workflows use real IPC, Markdown and PGlite. Synthetic facts live in
 * this test's isolated workspace; no live provider or personal records are used. */
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

async function prepareMemory({ app, page, workspace }) {
  await finishOnboarding(page)
  await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  await expect(page.getByRole('button', { name: '打开文件', exact: true }).first()).toBeVisible()
  return await page.evaluate(async () => {
    const settings = await window.knowex.memory.getSettings()
    await window.knowex.memory.saveSettings({ ...settings, enabled: true })
    return await Promise.race([
      window.knowex.memory.remember({ layer: 'workspace', claim: '石墨烯测试记忆：电导率需要独立复现。', kind: 'fact', entitySlugs: ['石墨烯'], notability: 'high' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Memory save did not settle within 15 seconds')), 15_000))
    ])
  })
}

test('switching workspaces keeps profile Memory and isolates project facts and stale IDs', async ({ knowex }, testInfo) => {
  const { page, app, root, workspace } = knowex
  const first = await prepareMemory(knowex)
  await page.evaluate(() => window.knowex.memory.remember({ layer: 'profile', claim: '跨项目保留的个人偏好。', kind: 'preference' }))
  await page.getByRole('button', { name: '记忆', exact: true }).click()
  await page.getByRole('tab', { name: '搜索', exact: true }).click()
  await expect(page.locator('.memory-fact-card')).toHaveCount(2)
  await page.keyboard.press('Escape')
  const secondWorkspace = join(root, 'second-workspace'); await mkdir(secondWorkspace); await choosePath(app, secondWorkspace)
  await page.locator('.workspace-pill').click()
  await expect(page.locator('.workspace-pill')).toContainText('second-workspace')
  const second = await page.evaluate(() => window.knowex.memory.remember({ layer: 'workspace', claim: '第二项目独立的实验结论。', kind: 'fact' }))
  await page.getByRole('button', { name: '记忆', exact: true }).click()
  await expect(page.locator('.memory-fact-card')).toHaveCount(2)
  await expect(page.locator('.memory-fact-card').filter({ hasText: '第二项目独立' })).toBeVisible()
  await expect(page.locator('.memory-fact-card').filter({ hasText: '个人偏好' })).toBeVisible()
  await expect(page.locator('.memory-fact-card').filter({ hasText: '石墨烯测试' })).toHaveCount(0)
  expect(await page.evaluate(id => window.knowex.memory.getFact({ factId: id }), first.factId)).toBeUndefined()
  await page.screenshot({ path: testInfo.outputPath('memory-workspace-isolation.png') })
  await page.keyboard.press('Escape'); await choosePath(app, workspace); await page.locator('.workspace-pill').click()
  await page.getByRole('button', { name: '记忆', exact: true }).click()
  await expect(page.locator('.memory-fact-card').filter({ hasText: '石墨烯测试' })).toBeVisible()
  await expect(page.locator('.memory-fact-card').filter({ hasText: '第二项目独立' })).toHaveCount(0)
  expect(await page.evaluate(id => window.knowex.memory.getFact({ factId: id }), second.factId)).toBeUndefined()
  expect(knowex.errors).toEqual([])
})

test('saved Memory can be recalled, corrected and forgotten from the real interface', async ({ knowex }, testInfo) => {
  const { page, errors } = knowex
  const saved = await prepareMemory(knowex)
  expect(saved.status).toBe('committed')
  const recalled = await page.evaluate(() => window.knowex.memory.recall({ query: '石墨烯' }))
  expect(recalled.items.map(item => item.fact.id)).toEqual([saved.factId])
  await page.getByRole('button', { name: '记忆', exact: true }).click()
  await page.getByRole('tab', { name: '搜索', exact: true }).click()
  await expect(page.locator('.memory-detail h3')).toContainText('石墨烯测试记忆')
  await page.screenshot({ path: testInfo.outputPath('memory-fact.png') })
  await page.getByRole('button', { name: '修正', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '修正事实表述', exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: '修正事实表述', exact: true }).fill('石墨烯修正记忆：已验证本地保存。')
  await page.getByRole('button', { name: '保存修正', exact: true }).click()
  await expect(page.locator('.memory-detail h3')).toHaveText('石墨烯修正记忆：已验证本地保存。')
  await expect(page.getByRole('status').filter({ hasText: '已保存到本机' })).toBeVisible()
  await page.getByRole('button', { name: '忘记', exact: true }).click()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  expect((await page.evaluate(id => window.knowex.memory.getFact({ factId: id }), saved.factId)).state).toBe('active')
  await page.getByRole('button', { name: '忘记', exact: true }).click()
  await page.getByRole('textbox', { name: '忘记原因', exact: true }).fill('测试记录已完成')
  await page.getByRole('button', { name: '确认忘记', exact: true }).click()
  await expect(page.locator('.memory-detail dd').filter({ hasText: '已忘记' })).toBeVisible()
  expect((await page.evaluate(() => window.knowex.memory.recall({ query: '石墨烯' }))).items).toEqual([])
  await page.getByRole('button', { name: '永久删除', exact: true }).click()
  const confirm = page.getByRole('button', { name: '确认永久删除', exact: true })
  await expect(confirm).toBeDisabled()
  await page.getByRole('textbox', { name: '输入 DELETE 以永久删除', exact: true }).fill('DELETE')
  await confirm.click()
  await expect(page.getByText('没有找到记忆事实。', { exact: true })).toBeVisible()
  expect(await page.evaluate(id => window.knowex.memory.getFact({ factId: id }), saved.factId)).toBeUndefined()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: '记忆中心' })).not.toBeVisible()
  expect(errors).toEqual([])
})
