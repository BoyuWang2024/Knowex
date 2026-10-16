/** Real local Codex acceptance of all seven workflows. Inputs are synthetic or
 * public Crossref metadata; no user documents or cloud API credentials are used. */
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
async function openSkills(app) {
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.find(item => item.id === 'tools').submenu.items.find(item => item.label === '科研 Skills…').click())
}
test('installed Codex runs all bundled research workflows and preserves scientific limits', async ({ knowex }, testInfo) => {
  test.setTimeout(240000)
  const { app, page, workspace, errors } = knowex
  await finishOnboarding(page)
  const detected = await page.evaluate(() => window.knowex.ai.detectLocalTools())
  const codex = detected.find(item => item.tool === 'codex' && item.installed)
  expect(codex?.executablePath).toBeTruthy()
  await page.evaluate(async executablePath => {
    await window.knowex.ai.saveConnection({ id: 'skills-live', name: 'Skills local Codex', provider: 'codex', transport: 'codex-cli', executablePath, model: 'gpt-6.1-sol', reasoningEffort: 'low' }); await window.knowex.ai.setActiveConnection('skills-live')
    const p = await window.knowex.preferences.get(); await window.knowex.preferences.save({ ...p, zoteroAutoSync: false })
  }, codex.executablePath)
  await choosePath(app, workspace); await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  await openSkills(app)
  const dialog = page.locator('.skills-dialog')
  const cases = [
    ['paper-translation', '请翻译成中文，保留限定语、数字和单位。', 'The observational study included 42 participants. A dose of 5 mg may be associated with improvement; causality was not established.', [/42/, /5\s*mg|5\s*毫克/, /可能/, /因果/]],
    ['paper-deep-reading', '精读这段合成研究，简短列出证据和无法判断的项目。', 'Synthetic study S1: Observational sample n=12; association p=0.04. No control group or adjustment details were supplied.', [/12/, /0\.04/, /未|缺|无法/]],
    ['citation-verification', '核对这条虚构测试引文；不能补造字段。', 'Synthetic reference: A Fictional Study of Samples, Test Author, 2020. DOI, journal and retrieved metadata were not provided.', [/未|缺|无法/, /DOI/i]],
    ['literature-synthesis', '简短综合两项合成研究，指出范围限制。', 'S1: n=12, observational, a positive association. S2: n=20, observational, no significant association. Only these short excerpts are available; there was no systematic search.', [/12/, /20/, /局限|限制|系统/]],
    ['scientific-writing', '把材料写成简短结果段落，并保留不确定性。', 'Synthetic study: 42 participants; mean difference 2 units, 95% CI -1 to 5. No other results or methods supplied.', [/42/, /95%|95％/, /-1|−1/]],
    ['peer-review', '这是公开合成稿件，允许所选 AI 分析。请模拟审稿。', 'Synthetic public draft: an observational n=12 study claims that exposure causes improvement. No comparison group, adjustment, effect size or uncertainty was reported.', [/12/, /因果|因果性|cause/i, /缺|未|不足/]],
    ['literature-search', '为合成主题“graph neural networks for materials”给出检索策略；没有检索记录，不得列真实文献。', '', [/检索/, /未|没有|尚|需要/]]
  ]
  for (const [name, question, material, patterns] of cases) {
    await dialog.getByRole('combobox', { name: '科研流程', exact: true }).selectOption(`builtin:${name}`)
    await dialog.getByLabel('模型', { exact: true }).fill('gpt-6.1-sol')
    await dialog.getByRole('combobox', { name: '推理强度', exact: true }).selectOption('low')
    await dialog.getByRole('textbox', { name: '任务要求', exact: true }).fill(question + ' 回答不超过350字，不调用工具，不委托其他代理。')
    await dialog.getByRole('textbox', { name: '原文材料', exact: true }).fill(material)
    await dialog.getByRole('button', { name: '运行技能', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '运行技能', exact: true })).toBeEnabled({ timeout: 90000 })
    await expect(dialog.locator('.inline-error')).toHaveCount(0)
    const output = await dialog.getByRole('textbox', { name: '可编辑结果', exact: true }).inputValue()
    for (const pattern of patterns) expect(output).toMatch(pattern)
    if (name !== 'citation-verification') expect(output).not.toMatch(/10\.\d{4,9}\//)
    await testInfo.attach(name, { body: output, contentType: 'text/plain' })
    await dialog.getByRole('button', { name: '保存为笔记', exact: true }).click()
    await expect(dialog.locator('.skill-result [role=status]')).toContainText('已保存')
  }
  expect(await page.evaluate(() => window.knowex.skills.history())).toHaveLength(7)
  await page.screenshot({ path: testInfo.outputPath('skills-codex-live.png') })
  expect(errors).toEqual([])
})
test('Crossref search returns dated DOI records in the task evidence panel', async ({ knowex }, testInfo) => {
  const { app, page, errors } = knowex
  await finishOnboarding(page); await openSkills(app)
  const dialog = page.locator('.skills-dialog')
  await dialog.locator('.skill-search summary').click()
  await dialog.getByRole('textbox', { name: '文献检索词', exact: true }).fill('Watson Crick structure deoxyribose nucleic acid')
  await dialog.getByRole('button', { name: '检索文献', exact: true }).click()
  await expect(dialog.locator('.skill-sources a').first()).toBeVisible({ timeout: 45000 })
  const links = await dialog.locator('.skill-sources a').evaluateAll(nodes => nodes.map(node => ({ title: node.textContent, href: node.href })))
  expect(links.length).toBeGreaterThan(0)
  for (const link of links) expect(link.href).toMatch(/^https:\/\/doi\.org\/10\./)
  await testInfo.attach('crossref-records', { body: JSON.stringify(links, null, 2), contentType: 'application/json' })
  await page.screenshot({ path: testInfo.outputPath('skills-crossref.png') })
  expect(errors).toEqual([])
})

test('GitHub skill folder preview pins provenance, license and required tooling', async ({ knowex }, testInfo) => {
  const { app, page, errors } = knowex
  await finishOnboarding(page); await openSkills(app)
  const dialog = page.locator('.skills-dialog')
  await dialog.getByRole('button', { name: '管理技能', exact: true }).click()
  await dialog.getByRole('textbox', { name: '公开 GitHub 仓库或技能目录地址', exact: true }).fill('https://github.com/K-Dense-AI/scientific-agent-skills/tree/a1043ef544e3a100c28e70a736b6cf32554d0677/skills/scientific-critical-thinking')
  await dialog.getByRole('button', { name: '预览 GitHub 导入', exact: true }).click()
  await expect(dialog.locator('.skill-preview')).toContainText('scientific-critical-thinking', { timeout: 90000 })
  await expect(dialog.locator('.skill-preview')).toContainText('MIT')
  await expect(dialog.locator('.skill-preview')).toContainText('a1043ef544e3a100c28e70a736b6cf32554d0677')
  await expect(dialog.locator('.skill-preview')).toContainText('Unsupported tools')
  await dialog.locator('.skill-preview').getByRole('checkbox').check()
  await dialog.getByRole('button', { name: '安装所选技能', exact: true }).click()
  await expect(dialog.locator('.skill-card').filter({ hasText: 'scientific-critical-thinking' })).toContainText('需要适配后才能运行')
  await page.screenshot({ path: testInfo.outputPath('skills-github-provenance.png') })
  expect(errors).toEqual([])
})
