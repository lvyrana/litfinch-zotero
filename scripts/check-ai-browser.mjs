import { requireBrowserPreflight, browserOptions } from './browser-fixture.mjs'
const { chromium } = await import(process.env.PAPERMIND_PLAYWRIGHT_MODULE || 'playwright')
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const artifacts = await mkdtemp(join(tmpdir(), 'litfinch-personal-ai-ui-'))
requireBrowserPreflight()
const browser = await chromium.launch(browserOptions)
try {
  const page = await browser.newPage({ viewport: { width: 500, height: 900 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(5000)
  await page.route('**/*', route => route.abort())
  await page.goto('about:blank')
  await page.setContent('<main id="settings" style="font:15px system-ui;line-height:1.6;padding:20px"></main>')
  await page.evaluate(() => {
    const prefs = window.__prefs = new Map(), logins = window.__logins = [], requests = window.__requests = []
    window.PaperMind = {}
    window.Zotero = { Prefs: { get: key => prefs.get(key), set: (key, value) => prefs.set(key, value) } }
    window.Services = { logins: {
      findLogins() { throw new Error('Synchronous lookup unavailable') },
      searchLoginsAsync: async ({ origin, httpRealm }) => logins.filter(x => x.origin === origin && x.httpRealm === httpRealm),
      addLoginAsync: async entry => logins.push(entry),
      modifyLoginAsync: async (old, entry) => logins.splice(logins.indexOf(old), 1, entry),
      removeLoginAsync: async entry => logins.splice(logins.indexOf(entry), 1),
    } }
    window.Components = { interfaces: {}, Constructor: function () { return function (origin, _, httpRealm, username, password) { Object.assign(this, { origin, httpRealm, password }) } } }
    window.__modelMode = 'ok'
    window.fetch = async (url, options) => {
      requests.push({ url, options })
      if (!url.endsWith('/models')) return { ok: true, json: async () => ({ choices: [{ message: { content: 'Synthetic answer' } }] }) }
      if (__modelMode === 'error') return { ok: false, status: 503 }
      if (__modelMode === 'pending') return new Promise(resolve => { window.__finishModels = resolve })
      if (__modelMode === 'google') return { ok: true, json: async () => ({ data: [
        { id: 'models/gemini-2.5-flash' }, { id: 'models/gemini-2.5-flash-lite' }, { id: 'models/gemini-3.5-flash-lite' }
      ] }) }
      return { ok: true, json: async () => ({ data: __modelMode === 'empty' ? [] : [{ id: 'synthetic-reader' }, { id: 'synthetic-translator' }] }) }
    }
    window.__render = () => {
      const root = document.querySelector('main'); root.replaceChildren()
      const el = (tag, text, parent) => { const node = document.createElement(tag); if (text) node.textContent = text; parent.append(node); return node }
      const button = (parent, text, fn) => { const node = el('button', text, parent); node.style.margin = '8px'; node.onclick = fn; return node }
      PaperMindAI.render(window, root, el, button, __render)
    }
  })
  for (const file of ['bootstrap.js', 'ai.js']) await page.addScriptTag({ path: fileURLToPath(new URL('../' + file, import.meta.url)) })
  await page.evaluate(() => __render())
  const service = page.getByLabel('API 服务商', { exact: true })
  const base = page.getByLabel('API 基础地址', { exact: false })
  const key = page.getByLabel('个人 API 密钥', { exact: false })
  const model = page.getByLabel('精读模型', { exact: true })
  const translation = page.getByLabel('翻译模型（留空使用精读模型）', { exact: true })
  const discover = page.getByRole('button', { name: '获取可用模型' })
  const forget = page.getByRole('button', { name: '移除本机密钥' })
  const google = 'https://generativelanguage.googleapis.com/v1beta/openai'
  const selected = () => service.locator('option:checked').textContent()
  assert.equal(await service.isVisible(), false)
  await page.getByLabel('连接方式').selectOption('api')
  assert.equal(await service.isVisible(), true)
  assert.equal(await selected(), 'OpenAI')
  for (const [label, url] of [
    ['Google Gemini', google],
    ['DeepSeek', 'https://api.deepseek.com'],
    ['阿里云百炼（北京）', 'https://dashscope.aliyuncs.com/compatible-mode/v1'],
    ['阿里云百炼（新加坡）', 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1'],
    ['Ollama（本机）', 'http://localhost:11434/v1'],
    ['OpenAI', 'https://api.openai.com/v1'],
    ['自定义', ''],
  ]) {
    await service.selectOption({ label })
    assert.equal(await base.inputValue(), url)
  }
  assert.deepEqual(await page.evaluate(() => [__requests.length, __prefs.size, __logins.length]), [0, 0, 0])
  await page.getByLabel('API 基础地址', { exact: false }).fill('https://synthetic-ai.example/v1')
  await page.getByLabel('个人 API 密钥', { exact: false }).fill('synthetic-test-key')
  await page.getByRole('button', { name: '获取可用模型', exact: true }).click()
  await page.getByText('已获取 2 个模型；分别选择后保存连接。', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => __prefs.size), 0)
  assert.equal(await page.evaluate(() => __logins.length), 0)
  await page.getByLabel('从列表选择精读模型', { exact: true }).selectOption('synthetic-reader')
  await page.getByLabel('从列表选择翻译模型', { exact: true }).selectOption('synthetic-translator')
  await page.screenshot({ path: join(artifacts, 'model-picker-selected.png'), fullPage: true })
  await page.getByRole('button', { name: '检查连接', exact: true }).click()
  await page.getByText('连接成功，模型列表包含精读和翻译模型；尚未测试生成。', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => __requests.length), 2)
  assert.equal(await page.evaluate(() => [...__prefs.values()].join().includes('synthetic-test-key')), false)
  assert.equal(await page.getByLabel('个人 API 密钥', { exact: false }).inputValue(), '')
  assert.equal(await page.getByLabel('精读模型', { exact: true }).inputValue(), 'synthetic-reader')
  assert.equal(await page.getByLabel('翻译模型（留空使用精读模型）', { exact: true }).inputValue(), 'synthetic-translator')
  assert.equal(await selected(), '自定义')
  assert.equal(await base.inputValue(), 'https://synthetic-ai.example/v1')
  await page.screenshot({ path: join(artifacts, 'personal-api-settings.png') })
  await page.evaluate(async () => {
    await PaperMindAI.request(window, '/api/translate', { text: 'Original sentence' })
    await PaperMindAI.request(window, '/api/chat', { message: 'Explain the sentence' })
  })
  assert.deepEqual(await page.evaluate(() => __requests.filter(x => x.options.body).map(x => JSON.parse(x.options.body).model)), ['synthetic-translator', 'synthetic-reader'])
  // Discovery failure and stale requests must not erase drafts or import a previous service's choices.
  await page.getByLabel('精读模型', { exact: true }).fill('manual-reader')
  await page.evaluate(() => { __modelMode = 'error' })
  await page.getByRole('button', { name: '获取可用模型', exact: true }).click()
  await page.getByText('获取模型失败，已保留当前输入。', { exact: false }).waitFor()
  assert.equal(await page.getByLabel('精读模型', { exact: true }).inputValue(), 'manual-reader')
  assert.equal(await page.getByLabel('翻译模型（留空使用精读模型）', { exact: true }).inputValue(), 'synthetic-translator')
  await page.evaluate(() => { __modelMode = 'empty' })
  await page.getByRole('button', { name: '获取可用模型', exact: true }).click()
  await page.getByText('服务返回的模型列表为空，已保留当前输入，可手动填写。', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('精读模型', { exact: true }).inputValue(), 'manual-reader')
  await page.evaluate(() => { __modelMode = 'pending' })
  await page.getByRole('button', { name: '获取可用模型', exact: true }).click()
  await page.waitForFunction(() => typeof __finishModels === 'function')
  await page.getByLabel('API 基础地址', { exact: false }).fill('https://changed-service.example/v1')
  await page.evaluate(() => __finishModels({ ok: true, json: async () => ({ data: [{ id: 'stale-service-model' }] }) }))
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await page.getByLabel('从列表选择精读模型', { exact: true }).isDisabled(), true)
  assert.equal(await page.getByLabel('从列表选择精读模型', { exact: true }).locator('option').count(), 1)
  assert.equal(await page.getByLabel('精读模型', { exact: true }).inputValue(), 'manual-reader')
  assert.equal(await translation.inputValue(), '')
  await page.getByLabel('API 基础地址', { exact: false }).fill('https://synthetic-ai.example/v1')
  assert.equal(await translation.inputValue(), 'synthetic-translator')
  await page.evaluate(() => { __modelMode = 'ok' })
  await page.getByLabel('个人 API 密钥', { exact: false }).fill('误复制的普通文字')
  await page.getByRole('button', { name: '保存连接', exact: true }).click()
  await page.getByText('密钥格式无效：请复制完整密钥，避免中文、内部空白或换行。当前已存密钥未修改。', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => __logins[0].password), 'synthetic-test-key')
  assert.equal(await page.getByLabel('个人 API 密钥', { exact: false }).inputValue(), '')
  assert.deepEqual(await page.getByLabel('连接方式').locator('option').evaluateAll(nodes => nodes.map(n => n.value)), ['none', 'api'])
  await page.getByLabel('连接方式').selectOption('none')
  await page.getByText('连接方式已更改，请保存并检查连接。', { exact: true }).waitFor()
  await page.getByLabel('连接方式').selectOption('api')
  await base.fill('https://generativelanguage.googleapis.com/v1beta/openai/')
  assert.equal(await selected(), 'Google Gemini')
  await page.getByLabel('个人 API 密钥', { exact: false }).fill('synthetic-key')
  await page.evaluate(() => { __modelMode = 'google' })
  await page.getByRole('button', { name: '获取可用模型' }).click()
  const reader = page.getByLabel('从列表选择精读模型')
  const translator = page.getByLabel('从列表选择翻译模型')
  for (const select of [reader, translator]) {
    assert.match(await select.locator('option[value="models/gemini-2.5-flash"]').textContent(), /新用户/)
    assert.match(await select.locator('option[value="models/gemini-2.5-flash-lite"]').textContent(), /使用记录/)
    assert.equal(await select.locator('option[value="models/gemini-3.5-flash-lite"]').textContent(), 'models/gemini-3.5-flash-lite')
  }
  await reader.selectOption('models/gemini-3.5-flash-lite')
  await translator.selectOption('models/gemini-2.5-flash')
  const notice = page.getByRole('status')
  await notice.filter({ hasText: /翻译.*新用户.*gemini-3\.5-flash-lite/ }).waitFor()
  await page.screenshot({ path: join(artifacts, 'gemini-access.png'), fullPage: true })
  await page.getByLabel('翻译模型（留空使用精读模型）').fill('')
  await notice.waitFor({ state: 'hidden' })
  await page.getByLabel('精读模型', { exact: true }).fill('gemini-2.5-flash')
  await notice.filter({ hasText: /精读.*翻译.*新用户/ }).waitFor()
  assert.equal(await reader.inputValue(), 'models/gemini-2.5-flash')
  await base.fill('https://proxy.example/v1')
  await notice.waitFor({ state: 'hidden' })
  assert.equal(await selected(), '自定义')
  assert.equal(await key.inputValue(), '')
  await key.fill('synthetic-proxy-key')
  await page.getByRole('button', { name: '获取可用模型' }).click()
  assert.equal(await reader.locator('option[value="models/gemini-2.5-flash"]').textContent(), 'models/gemini-2.5-flash')
  await reader.selectOption('models/gemini-2.5-flash')
  await base.fill('https://proxy.example/v1/')
  assert.equal(await key.inputValue(), 'synthetic-proxy-key')
  await base.fill('https://another-proxy.example/v1')
  assert.equal(await key.inputValue(), '')
  assert.equal(await model.inputValue(), '')
  await service.selectOption({ label: 'OpenAI' })
  await service.selectOption({ label: '自定义' })
  assert.equal(await base.inputValue(), 'https://another-proxy.example/v1')
  // A saved 0.10.4 connection has no provider field. Switching is a local draft.
  await service.selectOption({ label: 'Google Gemini' })
  await key.fill('google-only')
  await model.fill('models/gemini-4-hydrogen')
  await translation.fill('models/gemini-3.5-flash-lite')
  await page.getByRole('button', { name: '保存连接' }).click()
  assert.equal(await selected(), 'Google Gemini')
  assert.equal(await key.inputValue(), '')
  assert.equal(await forget.isVisible(), true)
  const saved = await page.evaluate(() => PaperMindAI.config())
  assert.deepEqual(saved, { mode: 'api', base: google, model: 'models/gemini-4-hydrogen', translationModel: 'models/gemini-3.5-flash-lite' })
  await page.evaluate(() => { __modelMode = 'pending'; delete window.__finishModels })
  await key.fill('unsaved-google-key')
  await discover.click()
  await page.waitForFunction(() => typeof __finishModels === 'function')
  const before = await page.evaluate(() => __requests.length)
  await service.selectOption({ label: 'DeepSeek' })
  await page.evaluate(() => __finishModels({ ok: true, json: async () => ({ data: [{ id: 'stale-google-model' }] }) }))
  assert.equal(await key.inputValue(), '')
  assert.equal(await model.inputValue(), '')
  assert.equal(await translation.inputValue(), '')
  assert.equal(await reader.isDisabled(), true)
  assert.equal(await forget.isVisible(), false)
  await discover.click()
  await page.getByText(/请填写当前服务的 API 密钥/).waitFor()
  assert.equal(await page.evaluate(() => __requests.length), before)
  await page.evaluate(() => { __modelMode = 'ok' })
  await service.selectOption({ label: 'Ollama（本机）' })
  await discover.click()
  assert.deepEqual(await page.evaluate(() => [__requests.at(-1).url, __requests.at(-1).options.headers]), ['http://localhost:11434/v1/models', {}])
  await service.selectOption({ label: 'Google Gemini' })
  assert.equal(await model.inputValue(), saved.model)
  assert.equal(await translation.inputValue(), saved.translationModel)
  await discover.click()
  assert.deepEqual(await page.evaluate(() => [__requests.at(-1).url, __requests.at(-1).options.headers.Authorization]), [google + '/models', 'Bearer google-only'])
  assert.deepEqual(await page.evaluate(() => PaperMindAI.config()), saved)
  await page.evaluate(() => { __modelMode = 'pending'; delete window.__finishModels })
  await page.getByRole('button', { name: '检查连接' }).click()
  await page.waitForFunction(() => typeof __finishModels === 'function')
  await service.selectOption({ label: 'DeepSeek' })
  await model.fill('new-draft')
  await page.evaluate(() => __finishModels({ ok: true, json: async () => ({ data: [] }) }))
  assert.equal(await selected(), 'DeepSeek')
  assert.equal(await model.inputValue(), 'new-draft')
  assert.deepEqual(errors, [])
  console.log('Personal AI settings browser checks passed. Synthetic data; no provider call. Screenshots: ' + artifacts)
} finally { await browser.close() }
