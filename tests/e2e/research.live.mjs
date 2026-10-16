/** Live CLI + Crossref integration on a synthetic public literature query.
 * The temporary profile never imports user notes, keys or personal documents. */
import { test, expect, finishOnboarding } from './fixtures.mjs'

test('Codex plans a literature query and real Crossref records reach the research panel', async ({ knowex }, testInfo) => {
  test.setTimeout(180_000)
  const { page } = knowex
  await finishOnboarding(page)
  const detected = await page.evaluate(() => window.knowex.ai.detectLocalTools())
  const codex = detected.find(item => item.tool === 'codex')
  expect(codex.status).toBe('available')
  await page.evaluate(async path => {
    const settings = await window.knowex.preferences.get(); await window.knowex.preferences.save({ ...settings, zoteroAutoSync: false })
    await window.knowex.ai.saveConnection({ id: 'research-cli', name: 'Codex research', provider: 'codex', transport: 'codex-cli', executablePath: path })
    await window.knowex.ai.setActiveConnection('research-cli')
  }, codex.executablePath)
  await page.reload()
  await page.locator('.workspace-tabs').getByRole('button', { name: '检索', exact: true }).click()
  await page.getByRole('combobox', { name: '检索方式', exact: true }).selectOption('ai')
  const panel = page.locator('.ai-research-panel')
  const model = panel.getByRole('combobox', { name: '模型', exact: true })
  await expect(model.locator('option[value="gpt-6.1-sol"]')).toHaveCount(1, { timeout: 30_000 })
  await model.selectOption('gpt-6.1-sol')
  await panel.getByRole('combobox', { name: '推理强度', exact: true }).selectOption('low')
  await panel.getByRole('textbox', { name: '文献检索问题', exact: true }).fill('查找关于 Transformer 神经网络的 Attention Is All You Need 论文，仅生成检索词。')
  await panel.getByRole('button', { name: '检索文献', exact: true }).click()
  await expect(panel.locator('.exa-inline-results article').first()).toBeVisible({ timeout: 120_000 })
  await expect(panel.locator('.exa-inline-results')).toContainText('Crossref')
  await expect(panel.locator('.exa-inline-results article').first()).toContainText(/DOI: 10\./)
  await page.screenshot({ path: testInfo.outputPath('codex-literature-search.png') })
  expect(knowex.errors).toEqual([])
})
