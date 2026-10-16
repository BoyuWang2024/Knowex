/** Real isolated Memory queue, IPC and HTTP provider. Provider output is a
 * deterministic fixture; no personal content or cloud account is used. */
import { createServer } from 'node:http'
import { join } from 'node:path'
import { test, expect, choosePath, finishOnboarding } from './fixtures.mjs'
import { writeSamplePdf } from './sample-document.mjs'
import { textContrasts } from './visual-checks.mjs'

const claim = 'Synthetic memory: keep the sample temperature at twenty degrees.'

async function setupJobs(knowex) {
  const { app, page, workspace, root } = knowex
  await finishOnboarding(page); await choosePath(app, workspace)
  await page.getByRole('button', { name: '选择工作区', exact: true }).first().click()
  const file = join(root, 'memory-jobs.pdf'); await writeSamplePdf(file); await choosePath(app, file)
  await page.getByRole('button', { name: '打开文件', exact: true }).first().click()
  await expect(page.locator('.textLayer')).toContainText('Knowex test document')
  const control = { requests: [], respond: (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ choices: [{ message: { content: 'invalid extraction JSON' } }] }))
  } }
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const parsed = JSON.parse(body); control.requests.push(parsed); control.respond(parsed, response)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  await page.evaluate(async port => {
    await window.knowex.ai.saveConnection({ id: 'memory-fixture', name: '记忆测试 API', provider: 'custom', transport: 'openai-chat-completions', model: 'memory-fixture', baseUrl: `http://127.0.0.1:${port}/v1`, endpointMode: 'base-url', apiKey: 'fixture-only', capabilities: { text: true, vision: false, streaming: false } })
  }, server.address().port)
  return { ...control, control, close: () => { server.closeAllConnections(); server.close() } }
}

async function configureExtraction(page, paused = false) {
  await page.evaluate(async paused => {
    const current = await window.knowex.memory.getSettings()
    await window.knowex.memory.saveSettings({ ...current, enabled: true, extractionConnectionId: 'memory-fixture', backgroundExtraction: { enabled: true, paused, annotations: true, savedConversations: false, zoteroImports: false } })
  }, paused)
}

async function createNote(page, text = claim) {
  return await page.evaluate(async text => {
    const [document] = await window.knowex.document.list()
    const region = await window.knowex.region.createMarkup({ documentId: document.id, kind: 'highlight', pageOrSlide: 1, rect: { x: .08, y: .05, width: .7, height: .05 }, zoomAtCapture: 1, color: 'yellow' })
    return await window.knowex.region.update({ regionId: region.note.id, title: '', annotation: text, tags: [], conversation: [] })
  }, text)
}

function replyWithFact(request, response) {
  const sourceClaim = request.messages.at(-1).content.match(/Synthetic memory:[^\n]+/)[0].trim()
  response.writeHead(200, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ candidates: [{ claim: sourceClaim, kind: 'fact', evidenceQuote: sourceClaim, confidence: .9, entitySlugs: [] }] }) } }] }))
}

test('manual corrections survive re-extraction and forgetting after reopening', async ({ knowex }) => {
  const { page } = knowex
  const api = await setupJobs(knowex)
  try {
    api.control.respond = replyWithFact
    await configureExtraction(page)
    const region = await createNote(page)
    const succeeded = () => page.evaluate(async () => (await window.knowex.memory.listActivity()).filter(item => item.metadata.state === 'succeeded').length)
    await expect.poll(succeeded).toBe(1)
    const openFact = async () => {
      await page.getByRole('button', { name: '记忆', exact: true }).click()
      // Sibling dialog identities must not leave orphan overlays after reload.
      await expect(page.locator('.memory-center')).toHaveCount(1)
      await page.getByRole('tab', { name: '搜索', exact: true }).click()
      await expect(page.locator('.memory-center')).toHaveCount(1)
      await page.locator('.memory-fact-card').first().click()
    }
    const corrected = 'Synthetic corrected memory: use twenty-five degrees for this sample.'
    await openFact()
    await page.getByRole('button', { name: '修正', exact: true }).click()
    await page.locator('.memory-fact-form textarea').fill(corrected)
    await page.getByRole('button', { name: '保存修正', exact: true }).click()
    await expect(page.locator('.memory-detail h3')).toHaveText(corrected)
    await page.reload()
    const editSource = async suffix => page.evaluate(({ region, text }) => window.knowex.region.update({ regionId: region.note.id, title: '', annotation: text, tags: [], conversation: [] }), { region, text: claim + '\n' + suffix })
    await editSource('The source was edited after the manual correction.')
    await expect.poll(succeeded).toBe(2)
    let facts = await page.evaluate(() => window.knowex.memory.listFacts())
    expect(facts).toHaveLength(1)
    expect(facts[0]).toMatchObject({ claim: corrected, evidenceLevel: 'user_assertion' })
    expect(facts[0].provenance.supersededClaimHashes).toHaveLength(1)
    await openFact()
    await page.getByRole('button', { name: '忘记', exact: true }).click()
    await page.getByRole('button', { name: '确认忘记', exact: true }).click()
    await expect(page.locator('.memory-detail')).toContainText('已忘记')
    await page.keyboard.press('Escape')
    await editSource('Another later edit must not resurrect the rejected claim.')
    await expect.poll(succeeded).toBe(3)
    facts = await page.evaluate(() => window.knowex.memory.listFacts())
    expect(facts).toHaveLength(1)
    expect(facts[0]).toMatchObject({ claim: corrected, state: 'forgotten' })
    expect((await page.evaluate(() => window.knowex.memory.recall({ query: 'temperature' }))).items).toHaveLength(0)
    expect(api.requests).toHaveLength(3)
    expect(knowex.errors).toEqual([])
  } finally { api.close() }
})

test('extraction keeps separate evidence, accepts new facts in a note and treats no candidates as success', async ({ knowex }) => {
  const { page } = knowex
  const api = await setupJobs(knowex)
  try {
    api.control.respond = replyWithFact
    await configureExtraction(page)
    const first = await createNote(page)
    const second = await createNote(page)
    const activity = () => page.evaluate(() => window.knowex.memory.listActivity())
    await expect.poll(async () => (await activity()).filter(item => item.metadata.state === 'succeeded').length).toBe(2)
    let facts = await page.evaluate(() => window.knowex.memory.listFacts())
    expect(facts).toHaveLength(2)
    expect(new Set(facts.map(fact => fact.provenance.regionId))).toEqual(new Set([first.note.id, second.note.id]))
    const nextClaim = 'Synthetic memory: preserve the separate sample identifier ALPHA.'
    api.control.respond = (_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ candidates: [claim, nextClaim, nextClaim.toUpperCase()].map(value => ({ claim: value, kind: 'fact', evidenceQuote: value === claim ? claim : nextClaim, confidence: .9, entitySlugs: [] })) }) } }] }))
    }
    await page.evaluate(async ({ id, text }) => window.knowex.region.update({ regionId: id, title: '', annotation: text, tags: [], conversation: [] }), { id: first.note.id, text: claim + '\n' + nextClaim })
    await expect.poll(async () => (await activity()).filter(item => item.metadata.state === 'succeeded').length).toBe(3)
    facts = await page.evaluate(() => window.knowex.memory.listFacts())
    expect(facts.filter(fact => fact.provenance.regionId === first.note.id)).toHaveLength(2)
    api.control.respond = (_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ choices: [{ message: { content: '{"candidates":[]}' } }] }))
    }
    await createNote(page, 'This is a temporary observation with nothing durable to extract.')
    await expect.poll(async () => (await activity()).filter(item => item.metadata.state === 'succeeded').length).toBe(4)
    expect((await activity()).every(item => item.metadata.attempts === 1)).toBe(true)
    expect(api.requests).toHaveLength(4)
    expect(await page.evaluate(() => window.knowex.memory.listFacts())).toHaveLength(3)
    expect(knowex.errors).toEqual([])
  } finally { api.close() }
})

test('backfill pause survives reopening, resumes only its batch, and cancel stops the remaining request', async ({ knowex }, testInfo) => {
  const { page, app } = knowex
  const api = await setupJobs(knowex)
  const held = []
  try {
    await createNote(page, claim + ' Batch one.')
    await createNote(page, claim + ' Batch two.')
    await configureExtraction(page)
    api.control.respond = (request, response) => held.push([request, response])
    await page.getByRole('button', { name: '记忆', exact: true }).click()
    await page.getByRole('tab', { name: '回填', exact: true }).click()
    const panel = page.locator('.memory-backfill-panel')
    await expect(panel.getByRole('button', { name: '开始', exact: true })).toBeDisabled()
    await panel.getByRole('button', { name: '预览', exact: true }).click()
    await expect(panel.locator('dl')).toContainText('符合提取条件')
    expect(api.requests).toHaveLength(0)
    await panel.getByRole('button', { name: '开始', exact: true }).click()
    await expect.poll(() => held.length).toBe(2)
    await panel.getByRole('button', { name: '暂停', exact: true }).click()
    await expect(panel.getByRole('status')).toContainText('已暂停')
    const readActivity = () => page.evaluate(() => window.knowex.memory.listActivity())
    expect((await readActivity()).map(item => item.metadata)).toEqual(expect.arrayContaining([expect.objectContaining({ state: 'paused', attempts: 0 })]))
    await page.getByRole('tab', { name: '活动', exact: true }).click()
    await page.getByRole('tab', { name: '回填', exact: true }).click()
    await expect(panel.getByRole('button', { name: '继续', exact: true })).toBeEnabled()
    await page.reload()
    await page.getByRole('button', { name: '记忆', exact: true }).click()
    await page.getByRole('tab', { name: '回填', exact: true }).click()
    await expect(panel.getByRole('status')).toContainText('已暂停')
    api.control.respond = replyWithFact
    // Ordinary extraction must remain usable while this batch is paused.
    await createNote(page, claim + ' Ordinary independent job.')
    await expect.poll(async () => (await readActivity()).filter(item => item.metadata.state === 'succeeded').length).toBe(1)
    expect((await readActivity()).filter(item => item.metadata.state === 'paused')).toHaveLength(2)
    await panel.getByRole('button', { name: '继续', exact: true }).click()
    await expect(panel.getByRole('status')).toContainText('已完成')
    expect((await readActivity()).filter(item => item.metadata.state === 'succeeded')).toHaveLength(3)
    expect(api.requests).toHaveLength(5)

    await configureExtraction(page, true)
    await createNote(page, claim + ' Cancel this batch.')
    await configureExtraction(page)
    api.control.respond = (request, response) => held.push([request, response])
    await panel.getByRole('button', { name: '预览', exact: true }).click()
    await panel.getByRole('button', { name: '开始', exact: true }).click()
    await expect.poll(() => held.length).toBe(3)
    await panel.getByRole('button', { name: '取消', exact: true }).click()
    await expect(panel.getByRole('status')).toContainText('已取消')
    for (const args of held) replyWithFact(...args)
    await expect.poll(async () => (await readActivity()).filter(item => item.metadata.state === 'cancelled').length).toBe(1)
    expect((await page.evaluate(() => window.knowex.memory.recall({ query: 'temperature' }))).items).toHaveLength(3)
    await page.keyboard.press('Escape')
    await page.evaluate(async () => {
      const preferences = await window.knowex.preferences.get()
      await window.knowex.preferences.save({ ...preferences, appearance: { ...preferences.appearance, theme: 'dark' } })
      await window.knowex.language.set('en-US')
    })
    await page.reload(); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
    await page.getByRole('button', { name: 'Memory', exact: true }).click(); await page.getByRole('tab', { name: 'Backfill', exact: true }).click()
    await expect(panel.getByRole('status')).toContainText('Cancelled')
    await expect(panel.getByRole('button', { name: 'Resume', exact: true })).toBeDisabled()
    for (const sample of await textContrasts(panel, 'p, button:enabled')) expect(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
    expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('memory-backfill-dark.png') })
    expect(knowex.errors).toEqual([])
  } finally { api.close() }
})

test('changed extraction consent produces a visible preview error and allows a fresh retry', async ({ knowex }) => {
  const { page } = knowex
  const api = await setupJobs(knowex)
  try {
    await createNote(page); await configureExtraction(page)
    await page.getByRole('button', { name: '记忆', exact: true }).click(); await page.getByRole('tab', { name: '回填', exact: true }).click()
    const panel = page.locator('.memory-backfill-panel')
    await panel.getByRole('button', { name: '预览', exact: true }).click()
    await configureExtraction(page, true)
    await panel.getByRole('button', { name: '开始', exact: true }).click()
    await expect(panel.getByRole('alert')).toContainText('重新预览')
    expect(api.requests).toHaveLength(0)
    await panel.getByRole('button', { name: '预览', exact: true }).click()
    await expect(panel.locator('dl')).toContainText('请先启用提取并选择服务')
    await expect(panel.getByRole('button', { name: '开始', exact: true })).toBeDisabled()
    expect(knowex.errors).toEqual([])
  } finally { api.close() }
})

test('manual retry renews exhausted attempts, honors pause and preserves facts when activity is cleared', async ({ knowex }, testInfo) => {
  const { page, app } = knowex
  const api = await setupJobs(knowex)
  try {
    await configureExtraction(page); await createNote(page)
    const activity = () => page.evaluate(() => window.knowex.memory.listActivity())
    await expect.poll(async () => (await activity())[0]?.metadata.state).toBe('dead')
    expect(api.requests).toHaveLength(3)
    await configureExtraction(page, true)
    await page.getByRole('button', { name: '记忆', exact: true }).click()
    await page.getByRole('tab', { name: '活动', exact: true }).click()
    const row = page.locator('.memory-activity-row')
    await expect(row).toContainText('尝试次数: 3')
    await row.getByRole('button', { name: '重试', exact: true }).click()
    await expect(row).toContainText('排队中'); await expect(row).toContainText('尝试次数: 0')
    await expect(row.getByRole('button', { name: '重试', exact: true })).toBeDisabled()
    expect(api.requests).toHaveLength(3)
    api.control.respond = replyWithFact
    await configureExtraction(page)
    await expect.poll(async () => (await activity())[0]?.metadata.state).toBe('succeeded')
    expect(api.requests).toHaveLength(4)
    await page.locator('.memory-panel').getByRole('button', { name: '刷新', exact: true }).click()
    await expect(row).toContainText('已成功'); await expect(row).toContainText('尝试次数: 1')
    await expect(row.getByRole('button', { name: '重试', exact: true })).toBeDisabled()
    const facts = await page.evaluate(() => window.knowex.memory.recall({ query: 'temperature' }))
    expect(facts.items).toHaveLength(1)
    await page.keyboard.press('Escape')
    await page.evaluate(async () => {
      const preferences = await window.knowex.preferences.get()
      await window.knowex.preferences.save({ ...preferences, appearance: { ...preferences.appearance, theme: 'dark' } })
      await window.knowex.language.set('en-US')
    })
    await page.reload(); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 680))
    await page.getByRole('button', { name: 'Memory', exact: true }).click()
    await page.getByRole('tab', { name: 'Activity', exact: true }).click()
    for (const sample of await textContrasts(page.locator('.memory-center'), '.memory-panel p, .memory-activity-row strong, .memory-activity-row span, .memory-inline-actions button')) expect(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5)
    await page.screenshot({ path: testInfo.outputPath('memory-activity-dark.png') })
    await page.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(page.locator('.memory-activity-row')).toHaveCount(0)
    expect((await page.evaluate(() => window.knowex.memory.recall({ query: 'temperature' }))).items).toHaveLength(1)
    expect(knowex.errors).toEqual([])
  } finally { api.close() }
})
