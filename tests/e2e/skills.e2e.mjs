/** Skills distribution, import, UI/HTTP execution and Markdown persistence use
 * isolated profiles and synthetic documents, never a real cloud AI provider. */
import { createServer } from 'node:http'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chooseModel, test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { textContrasts } from './visual-checks.mjs'
import { skillZip } from './skill-zip-fixture.mjs'
export async function openSkills(app, en = false) {
  // Reload mounts the shell before startup completes; native menu commands are
  // intentionally ignored until the same readiness gate as visible controls.
  const page = await app.firstWindow()
  await page.locator('.app-shell:not([inert])').waitFor({ state: 'visible' })
  await app.evaluate(({ Menu }, english) => { const item = Menu.getApplicationMenu().items.find(item => item.id === 'tools').submenu.items.find(item => item.label === (english ? 'Research Skills…' : '科研 Skills…')); item.click() }, en)
}
test('Skills import preview, toggle, uninstall and bundled provenance survive reopening', async ({ knowex }, testInfo) => {
  const { app, page, root, errors } = knowex
  await finishOnboarding(page)
  await openSkills(app)
  const dialog = page.getByRole('dialog', { name: '科研 Skills', exact: true })
  await dialog.getByRole('button', { name: '管理技能', exact: true }).click()
  await expect(dialog.locator('.skill-card')).toHaveCount(7)
  const folder = join(root, 'my-paper-skill'); await mkdir(folder)
  await writeFile(join(folder, 'SKILL.md'), '---\nname: custom-research\ndescription: 用户自定义精读流程\nlicense: MIT\n---\nOnly summarize the supplied evidence and retain every number.')
  await choosePath(app, folder); await dialog.getByRole('button', { name: '导入文件夹', exact: true }).click()
  await expect(dialog.locator('.skill-preview')).toContainText('custom-research')
  await expect(dialog.locator('.skill-card')).toHaveCount(7)
  await dialog.getByRole('button', { name: '安装所选技能', exact: true }).click()
  const card = dialog.locator('.skill-card').filter({ hasText: 'custom-research' })
  await expect(card).toBeVisible(); await card.getByRole('checkbox', { name: '启用', exact: true }).uncheck()
  await expect.poll(async () => (await page.evaluate(() => window.knowex.skills.list())).find(item => item.name === 'custom-research').enabled).toBe(false)
  await dialog.locator('.skill-card').filter({ hasText: '文献检索' }).getByRole('button', { name: '指令与来源', exact: true }).click()
  await expect(dialog.locator('.skill-detail')).toContainText('literature-search')
  await dialog.locator('.skill-detail').getByText('PROVENANCE.md', { exact: true }).click()
  await expect(dialog.locator('.skill-detail')).toContainText('a1043ef544e3a100c28e70a736b6cf32554d0677')
  await page.screenshot({ path: testInfo.outputPath('skills-import.png') })
  await page.reload(); await openSkills(app)
  await dialog.getByRole('button', { name: '管理技能', exact: true }).click()
  await expect(card.getByRole('checkbox', { name: '启用', exact: true })).not.toBeChecked()
  await card.getByRole('button', { name: '卸载', exact: true }).click()
  await card.getByRole('button', { name: '确认卸载', exact: true }).click()
  await expect(card).toHaveCount(0)
  const archive = join(root, 'research.zip')
  await writeFile(archive, skillZip('bundle/zip-research/SKILL.md', '---\nname: zip-research\ndescription: ZIP workflow\nlicense: MIT\n---\nTranslate supplied material only.'))
  await choosePath(app, archive); await dialog.getByRole('button', { name: '导入 ZIP', exact: true }).click()
  await expect(dialog.locator('.skill-preview')).toContainText('zip-research')
  await dialog.getByRole('button', { name: '安装所选技能', exact: true }).click()
  await expect(dialog.locator('.skill-card').filter({ hasText: 'zip-research' })).toBeVisible()
  expect(await readFile(join(folder, 'SKILL.md'), 'utf8')).toContain('custom-research')
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByTitle('设置', { exact: true }).click()
  await page.locator('.settings-nav-item').filter({ has: page.locator('strong', { hasText: 'Skills' }) }).click()
  await expect(page.locator('.settings-dialog .skill-card')).toHaveCount(8)
  expect(errors).toEqual([])
})
test('Skills task parameters, cancellation and reviewed notes persist in the workspace', async ({ knowex }, testInfo) => {
  const { app, page, workspace, errors } = knowex; const requests = []
  const server = createServer(async (request, response) => {
    let raw = ''; for await (const chunk of request) raw += chunk
    const body = JSON.parse(raw); requests.push(body)
    if (JSON.stringify(body).includes('WAIT-FOR-CANCEL')) return
    response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ choices: [{ message: { content: '技能测试结果：样本 42，剂量 5 mg。' } }] }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    await finishOnboarding(page); await choosePath(app, workspace); await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
    await page.evaluate(async port => { await window.knowex.ai.saveConnection({ id: 'skill-fixture', name: 'Skill fixture', provider: 'custom', transport: 'openai-chat-completions', baseUrl: `http://127.0.0.1:${port}/v1`, endpointMode: 'base-url', model: 'default-model', apiKey: 'synthetic-only' }); await window.knowex.ai.setActiveConnection('skill-fixture'); const p = await window.knowex.preferences.get(); await window.knowex.preferences.save({ ...p, zoteroAutoSync: false }) }, server.address().port)
    await openSkills(app)
    const dialog = page.locator('.skills-dialog')
    await expect(dialog.getByRole('combobox', { name: '科研流程', exact: true })).toHaveValue('builtin:paper-translation')
    await chooseModel(dialog, 'skill-selected')
    await dialog.getByRole('combobox', { name: '推理强度', exact: true }).selectOption('medium')
    await dialog.getByRole('textbox', { name: '任务要求', exact: true }).fill('翻译成中文。')
    await dialog.getByRole('textbox', { name: '原文材料', exact: true }).fill('Sample size was 42 and dose was 5 mg. The association may be confounded.')
    await dialog.getByRole('button', { name: '运行技能', exact: true }).click()
    await expect(dialog.getByRole('textbox', { name: '可编辑结果', exact: true })).toHaveValue(/样本 42/)
    expect(requests[0]).toMatchObject({ model: 'skill-selected', reasoning_effort: 'medium' })
    expect(JSON.stringify(requests[0])).toContain('The association may be confounded')
    expect(JSON.stringify(requests[0])).toContain('限定语')
    await dialog.getByRole('textbox', { name: '可编辑结果', exact: true }).fill('已校对：样本 42；剂量 5 mg；相关性可能受到混杂影响。')
    await dialog.getByRole('button', { name: '保存为笔记', exact: true }).click()
    await expect(dialog.locator('.skill-result [role=status]')).toContainText('已保存')
    const [saved] = await page.evaluate(() => window.knowex.skills.history())
    const markdown = await readFile(join(workspace, 'notes', 'skills', saved.id + '.md'), 'utf8')
    expect(markdown).toContain('已校对'); expect(markdown).toContain('skill-selected'); expect(markdown).toContain('medium')
    await dialog.getByRole('textbox', { name: '任务要求', exact: true }).fill('WAIT-FOR-CANCEL')
    await dialog.getByRole('button', { name: '运行技能', exact: true }).click(); await dialog.getByRole('button', { name: '停止', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '运行技能', exact: true })).toBeEnabled()
    await expect(dialog.locator('.skill-result [role=status]')).toContainText('已保存')
    await page.reload(); await openSkills(app)
    await dialog.getByRole('button', { name: '已保存笔记', exact: true }).click()
    await dialog.locator('.skill-history > button').first().click()
    await expect(dialog.locator('.skill-history')).toContainText('相关性可能受到混杂影响')
    await page.screenshot({ path: testInfo.outputPath('skills-saved.png') })
    await dialog.getByRole('button', { name: '关闭', exact: true }).click()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
    await page.evaluate(async () => { await window.knowex.language.set('en-US'); const p = await window.knowex.preferences.get(); await window.knowex.preferences.save({ ...p, appearance: { ...p.appearance, theme: 'dark' } }) }); await page.reload(); await openSkills(app, true)
    await expect(dialog.getByRole('combobox', { name: 'Research workflow', exact: true })).toBeVisible()
    await dialog.getByRole('combobox', { name: 'Reasoning effort', exact: true }).focus(); await page.keyboard.press('Home'); await page.keyboard.press('Enter')
    await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))))
    for (const sample of await textContrasts(dialog, 'label > span, select, input, textarea, .button:not(:disabled)')) expect.soft(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
    expect(await dialog.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
    await page.screenshot({ path: testInfo.outputPath('skills-dark-en-980.png') })
    expect(errors).toEqual([])
  } finally { server.closeAllConnections(); server.close() }
})
