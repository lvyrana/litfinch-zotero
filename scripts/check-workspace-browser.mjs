// Local-only integration fixture. No real library, model, or profile writes.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { requireBrowserPreflight, browserOptions, installPersonalAI, assertPersonalTransport } from './browser-fixture.mjs'
const { chromium } = await import(process.env.PAPERMIND_PLAYWRIGHT_MODULE || 'playwright')
const artifacts = await mkdtemp(join(tmpdir(), 'litfinch-workspace-'))
requireBrowserPreflight()
const browser = await chromium.launch(browserOptions)
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 820 } })
  page.setDefaultTimeout(5000)
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  // Secure context enables native Web Crypto, but all traffic is intercepted.
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' }))
  await page.goto('https://local-papermind.test')
  await page.setContent(`<html><body style="margin:0;height:100vh;display:flex;flex-direction:column"><div id="zotero-tabs-toolbar" style="height:40px;display:flex;justify-content:end"><button id="zotero-tb-sync">同步</button></div><main style="display:flex;flex:1;min-height:0"><section id="zotero-items-tree" style="flex:1;padding:25px;background:#eee"><h2>本地 PDF · 模拟宿主</h2><p>The intervention estimate was uncertain.</p><div id="selection"></div></section><div id="zotero-context-splitter"></div><div id="zotero-context-pane">原生详情</div></main></body></html>`)
  await page.evaluate(() => {
    const files = window.__files = new Map(), notes = window.__notes = []
    const paper = window.__paper = { id: 1, key: 'PAPER123', libraryID: 1, isRegularItem: () => true, getCreators: () => [], getField: field => ({ title: '示例论文：干预效果与证据边界', abstractNote: 'Uncertain intervention estimates.' }[field] || '') }
    const attachment = window.__attachment = { id: 2, key: 'PDF12345', libraryID: 1, parentItemID: 1, isAttachment: () => true }
    window.__pdfReads = 0
    const app = window.__pdfApp = { pdfViewer: { currentPageNumber: 2 }, pdfDocument: { numPages: 3, getPage: async n => {
      window.__pdfReads++; return { getTextContent: async () => ({ items: [{ str: ['Background and study design.', 'Intervention estimates with confidence intervals.', 'Limitations and follow up.'][n - 1] }] }) }
    } } }
    const reader = window.__reader = { itemID: 2, _internalReader: { _primaryView: { _iframeWindow: { PDFViewerApplication: app } } } }
    const prefs = new Map([['extensions.papermind.uid', '123e4567-e89b-42d3-a456-426614174000'], ['extensions.papermind.configVersion', 3]])
    window.IOUtils = { makeDirectory: async () => {}, exists: async path => path === '/mock-profile/papermind-reading' || files.has(path), readJSON: async path => JSON.parse(files.get(path)), writeJSON: async (path, data) => files.set(path, JSON.stringify(data)) }
    window.PathUtils = { join: (...args) => args.join('/') }
    window.Services = { prompt: { prompt: (win, title, label, value) => { value.value += '\n人工补充'; return true } } }
    window.Components = {}
    window.Zotero_Tabs = { selectedID: 'reader-1' }
    window.Zotero = { Profile: { dir: '/mock-profile' }, Prefs: { get: key => prefs.get(key) }, debug() {},
      getMainWindow: () => window, getMainWindows: () => [window],
      Items: { get: id => id === 1 ? paper : attachment, getByLibraryAndKey: () => attachment },
      Libraries: { get: () => ({ libraryType: 'user', editable: true }) },
      Reader: { getByTabID: () => reader, registerEventListener() {}, _unregisterEventListenerByPluginID() {}, open: async (id, location) => { window.__lastOpen = { id, location } } },
      Item: class { setNote(html) { this.html = html } async saveTx() { notes.push(this.html); return notes.length } } }
    window.__aiRespond = messages => messages[0].content.startsWith('将以下原文译成中文') ? '另一段本地文字。'
      : messages.at(-1).content.includes('带读这篇论文的摘要')
      ? '这项研究评估干预效果，摘要报告的估计范围较宽。阅读时先抓住主要结果和估计精度。'
      : messages.at(-1).content.includes('直接讲解上一题')
      ? '估计不够精确，说明现有数据还不能把效果的大小说得很准。那能据此断定干预无效吗？'
      : messages.at(-1).content.includes('核对下面的作答')
      ? '【答对】\n对。原文说估计仍有不确定性，只凭这句话不能断言无效。'
      : messages.at(-1).content.includes('一次只问一题')
      ? '作者说干预效果的估计还不确定。这里的“不确定”意味着什么？'
      : '应结合区间估计与研究设计判断，原文第 2 页给出了估计范围。'
  })
  for (const file of ['bootstrap.js', 'sidebar.js', 'reader-context.js', 'workspace.js', 'memory.js']) await page.addScriptTag({ path: fileURLToPath(new URL('../' + file, import.meta.url)) })
  await installPersonalAI(page)
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url)))
  await page.route('https://local-papermind.test/icon.svg', route => route.fulfill({
    contentType: 'image/svg+xml', path: fileURLToPath(new URL('../icon.svg', import.meta.url)),
  }))
  await page.evaluate(version => { PaperMind.version = version }, manifest.version)
  await page.evaluate(() => {
    window.__auto = true
    window.__automaticChecks = 0
    PaperMind.autoUpdates = async enabled => {
      if (enabled !== undefined) window.__auto = enabled
      return { enabled: __auto, locked: false }
    }
    PaperMind.checkRelease = async () => { ++__automaticChecks; return { version: '0.10.4', order: -1 } }
    PaperMind.memory = PaperMindMemory; PaperMindMemory.workspace = PaperMindWorkspace
    Zotero.Libraries.userLibraryID = 1
    Zotero.Server = { port: 23119, Endpoints: {} }
    Zotero.Items.getAll = async () => [__paper]
    Zotero.Items.getByLibraryAndKey = (_, k) => k === __paper.key ? __paper : __attachment
    IOUtils.getChildren = async () => [...__files.keys()]
    IOUtils.setPermissions = async (path,mode) => {
      if (!path.endsWith('/litfinch-agent/session.json') || mode !== 0o600) throw new Error('Invalid session permissions')
    }
    IOUtils.stat = async () => ({ type: 'regular', lastModified: Date.now() })
    IOUtils.remove = async path => __files.delete(path)
    PaperMindWorkspace.install(PaperMindSidebar); PaperMindSidebar.workspace = PaperMindWorkspace; PaperMindSidebar.init('https://local-papermind.test/')
  })
  await page.getByRole('button', { name: '研雀阅读台', exact: true }).click()
  await page.getByText('本机阅读记录', { exact: true }).waitFor()
  await page.locator('#zotero-tabs-toolbar').screenshot({ path: join(artifacts, 'toolbar.png') })
  assert.equal(await page.locator('#papermind-toggle').textContent(), '')
  await page.waitForFunction(() => document.querySelector('#papermind-toggle img')?.naturalWidth > 0)
  const hint = page.getByLabel('阅读起步提示', { exact: true })
  assert.match(await hint.textContent(), /先点「读摘要」/)
  assert.equal(await page.locator('.pmw-start-action').textContent(), '读摘要')
  assert.deepEqual(await page.evaluate(() => [__requests.length, __files.size, __notes.length]), [0, 0, 0])
  await page.screenshot({ path: join(artifacts, 'start-abstract.png') })
  await page.setViewportSize({ width: 700, height: 600 })
  const narrow = await page.evaluate(() => {
    const content = document.querySelector('.pmw-scroll')
    return { width: content.clientWidth, scrollWidth: content.scrollWidth,
      inputBottom: document.querySelector('[data-input="chat"]').getBoundingClientRect().bottom,
      buttonRight: document.querySelector('.pmw-start-action').getBoundingClientRect().right }
  })
  assert.ok(narrow.scrollWidth <= narrow.width)
  assert.ok(narrow.inputBottom < 600); assert.ok(narrow.buttonRight <= 700)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: join(artifacts, 'start-narrow-dark.png') })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.evaluate(() => {
    window.__originalGetField = __paper.getField
    __paper.getField = field => field === 'abstractNote' ? '' : __originalGetField(field)
    PaperMindSidebar.refresh(PaperMindSidebar.sessionFor(__paper))
  })
  assert.match(await hint.textContent(), /条目没有摘要.*「阅读路线」/)
  assert.equal(await page.locator('.pmw-start-action').textContent(), '阅读路线')
  await page.screenshot({ path: join(artifacts, 'start-without-abstract.png') })
  await page.evaluate(() => {
    window.__originalPDF = __pdfApp.pdfDocument; __pdfApp.pdfDocument = null
    PaperMindSidebar.refresh(PaperMindSidebar.sessionFor(__paper))
  })
  assert.match(await hint.textContent(), /打开这篇的 PDF/)
  assert.equal(await page.locator('.pmw-start-action').count(), 0)
  assert.equal(await page.evaluate(() => __requests.length), 0)
  await page.evaluate(() => {
    __pdfApp.pdfDocument = __originalPDF; __paper.getField = __originalGetField
    window.__failNextRequest = true
    PaperMindSidebar.refresh(PaperMindSidebar.sessionFor(__paper))
  })
  await page.getByRole('button', { name: '读摘要', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: '个人 AI 服务返回 HTTP 503' }).waitFor()
  assert.equal(await hint.isVisible(), true)
  assert.equal(await page.getByRole('button', { name: '读摘要', exact: true }).isEnabled(), true)
  await page.getByRole('button', { name: '读摘要', exact: true }).click()
  await page.getByRole('heading', { name: '摘要带读', exact: true }).waitFor()
  assert.equal(await hint.count(), 0)
  assert.equal(await page.evaluate(() => __requests.length), 2)
  assert.match(await page.evaluate(() => __requests.at(-1).body.messages.at(-1).content), /带读这篇论文的摘要/)
  assert.equal(await page.evaluate(() => __pdfReads), 0)
  const abstractMaterial = await page.evaluate(() => JSON.parse(__requests.at(-1).body.messages[1].content.split('\n').slice(1).join('\n')))
  assert.deepEqual(Object.keys(abstractMaterial).sort(), ['abstract', 'title'])
  assert.equal(abstractMaterial.abstract, 'Uncertain intervention estimates.')
  assert.equal(await page.evaluate(() => PaperMindWorkspace.state(PaperMindSidebar.sessionFor(__paper)).coverage), '依据条目摘要')
  await page.setViewportSize({ width: 1100, height: 820 })
  await page.evaluate(() => {
    const getField = __paper.getField
    __paper.getField = field => field === 'title' ? 'LongTitle'.repeat(100) : getField(field)
    PaperMindSidebar.refresh(PaperMindSidebar.sessionFor(__paper))
  })
  const widths = await page.evaluate(() => ({ panel: document.querySelector('#papermind-panel').getBoundingClientRect().width,
    root: document.querySelector('.pmw').getBoundingClientRect().width,
    right: document.querySelector('.pmw').getBoundingClientRect().right, viewport: innerWidth }))
  assert.ok(widths.root <= widths.panel); assert.ok(widths.right <= widths.viewport)
  await page.getByRole('button', { name: '读当前页', exact: true }).click()
  await page.getByText('应结合区间估计与研究设计判断，原文第 2 页给出了估计范围。', { exact: true }).waitFor()
  await page.getByText('全文 3 页', { exact: true }).waitFor()
  // Earlier results stay in the timeline above the new one, which is scrolled into view.
  assert.equal(await page.getByRole('heading', { name: '摘要带读', exact: true }).count(), 1)
  assert.ok(await page.evaluate(() => { const c = document.querySelector('.pmw-scroll'); return c.scrollHeight - c.scrollTop - c.clientHeight < 40 }))
  await page.getByRole('button', { name: '存为卡片', exact: true }).last().click()
  await page.getByRole('button', { name: '卡片 · 1', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '✓ 已存卡片', exact: true }).isDisabled(), true)
  await page.locator('summary').filter({ hasText: '送到汇报' }).first().click()
  // A refresh rebuilds the panel; the menu the reader opened must stay open.
  await page.waitForFunction(() => PaperMindWorkspace.state(PaperMindSidebar.sessionFor(__paper)).openMenu)
  await page.evaluate(() => PaperMindSidebar.refresh(PaperMindSidebar.sessionFor(__paper)))
  assert.equal(await page.locator('details.pmw-menu[open]').count(), 1)
  await page.getByRole('button', { name: '发现', exact: true }).first().click()
  await page.getByRole('heading', { name: '单篇汇报' }).waitFor()
  await page.getByRole('button', { name: '保存汇报到 Zotero 笔记', exact: true }).click()
  await page.waitForFunction(() => __notes.length === 1)
  await page.getByRole('button', { name: '保存汇报到 Zotero 笔记', exact: true }).click()
  assert.equal(await page.evaluate(() => __notes.length), 1)
  assert.equal(await page.getByRole('button', { name: '汇报 · 1', exact: true }).getAttribute('aria-current'), 'page')
  await page.evaluate(() => {
    window.__longTitle = __paper.getField; __paper.getField = __originalGetField
    PaperMindWorkspace.state(PaperMindSidebar.sessionFor(__paper)).quiz = [
      {role:'user',content:'旧指令'}, {role:'assistant',content:'旧版练习内容',question:'考考自己'}]
  })
  await page.getByRole('button', { name: '自测', exact: true }).click()
  await page.getByText('之前的自测').click()
  await page.getByText('旧版练习内容').waitFor()
  await page.getByText('之前的自测').click()
  assert.equal(await page.getByLabel('自测回答').count(), 0)
  await page.getByRole('button', { name: '开始自测', exact: true }).click()
  assert.equal(await page.getByLabel('继续追问', {exact:true}).count(), 0)
  const tutor = page.locator('#papermind-panel')
  await tutor.getByText('作者说干预效果的估计还不确定。这里的“不确定”意味着什么？').waitFor()
  await tutor.getByRole('button', {name:'直接讲解'}).click()
  await tutor.getByText(/估计不够精确/).waitFor()
  await page.getByRole('textbox', { name: '自测回答', exact: true }).fill('不能。可能是估计不够精确。')
  await page.getByRole('button', { name: '核对回答', exact: true }).click()
  await page.waitForFunction(() => PaperMindWorkspace.state(PaperMindSidebar.sessionFor(__paper)).quiz.length === 8)
  await tutor.getByText('本篇学习进度').click()
  await tutor.getByText('提示后答对', { exact:true }).waitFor()
  assert.doesNotMatch(await tutor.innerText(), /【答对】|核对下面的作答/)
  assert.equal(await tutor.locator('footer').evaluate(e => e.scrollWidth <= e.clientWidth), true)
  await tutor.locator('.pmw-scroll').evaluate(e => { e.scrollTop = 0 })
  await tutor.screenshot({path:join(artifacts, 'tutor.png')})
  await page.evaluate(() => { __paper.getField = __longTitle })
  await tutor.getByRole('button', {name:'下一题',exact:true}).click()
  await tutor.getByText('研究方法 · 新题').waitFor()
  await tutor.getByText('之前的自测').click()
  await tutor.getByText(/我的回答：不能/).waitFor()
  for (const label of ['简单一点', '难一点']) {
    await tutor.getByRole('button', {name:label}).click()
    await page.waitForFunction(() => !PaperMindSidebar.sessionFor(__paper).busy)
  }
  assert.equal(await page.evaluate(() => PaperMindWorkspace.state(PaperMindSidebar.sessionFor(__paper)).quiz.length), 14)
  await page.getByRole('button', { name: '卡片 · 1', exact: true }).click()
  // Cards are edited in place with a multi-line box, not a one-line prompt.
  await page.locator('article.pmw-card').filter({ hasText: 'AI 解读' }).getByRole('button', { name: '编辑', exact: true }).click()
  const editBox = page.getByRole('textbox', { name: '编辑内容', exact: true })
  await page.waitForFunction(() => document.activeElement?.dataset.input === 'edit')
  await editBox.fill('第一段证据。\n\n第二段：个人补充。')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByText('个人编辑', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => PaperMindWorkspace.state(PaperMindSidebar.sessionFor(__paper)).cards[0].content), '第一段证据。\n\n第二段：个人补充。')
  await page.getByRole('button', { name: '写卡片', exact: true }).click()
  await editBox.fill('取消的草稿')
  await editBox.press('Escape')
  assert.equal(await editBox.count(), 0)
  await page.getByRole('heading', { name: '阅读卡片 · 1', exact: true }).waitFor()
  await page.evaluate(() => { __pdfApp.pdfViewer.currentPageNumber = 3 })
  await page.getByText('本地 PDF · 第 3 / 3 页', { exact: true }).waitFor()
  await page.evaluate(() => PaperMindSidebar.selectionPopup({ reader: __reader, doc: document, params: { annotation: { text: 'Selected local text.', position: { pageIndex: 2 } } }, append: node => document.getElementById('selection').appendChild(node) }))
  await page.getByRole('button', { name: '带入追问', exact: true }).click()
  // The question box is focused so the reader can dictate right away.
  await page.waitForFunction(() => document.activeElement?.dataset.input === 'chat')
  assert.equal(await page.getByRole('button', { name: '阅读', exact: true }).getAttribute('aria-current'), 'page')
  await page.getByRole('textbox', { name: '继续追问', exact: true }).fill('这段和前面的结果有什么联系？')
  await page.getByRole('button', { name: '发送', exact: true }).click()
  await page.waitForFunction(() => PaperMindSidebar.sessionFor(__paper).messages.length === 6, { }, { timeout: 5000 }).catch(async error => {
    console.log(await page.evaluate(() => ({ error: PaperMindSidebar.sessionFor(__paper).error,
      draft: PaperMindSidebar.sessionFor(__paper).draft, busy: PaperMindSidebar.sessionFor(__paper).busy,
      requests: __requests, messages: PaperMindSidebar.sessionFor(__paper).messages })))
    throw error
  })
  // The whole paper comes first as plain text; where the reader is sits right before the question.
  const sent = await page.evaluate(() => __requests.at(-1).body.messages.map(x => x.content))
  assert.match(sent[1], /\[读取范围：全文 3 页\][\s\S]*\[PDF 第 1 页\][\s\S]*\[PDF 第 3 页\]/)
  assert.match(sent.at(-2), /读者此刻停在 PDF 第 3 页。[\s\S]*「Selected local text\.」/)
  assert.equal(sent.at(-1), '这段和前面的结果有什么联系？')
  await page.evaluate(() => {
    const s = PaperMindSidebar.sessionFor(__paper)
    s.messages.push({ role: 'assistant', content: '**要点**\n- 第一条\n- 第二条\n\n1. 步骤一\n\n' + '长回答\n'.repeat(180) + '<img src=x onerror=alert(1)>' })
    PaperMindSidebar.refresh(s)
  })
  const layout = await page.evaluate(() => ({ bottom: document.querySelector('[data-input="chat"]').getBoundingClientRect().bottom,
    height: innerHeight, injected: document.querySelectorAll('.pmw img').length,
    lists: [document.querySelectorAll('.pmw-text ul > li').length, document.querySelectorAll('.pmw-text ol > li').length],
    scroll: document.querySelector('.pmw-scroll').scrollHeight > document.querySelector('.pmw-scroll').clientHeight }))
  assert.ok(layout.bottom < layout.height); assert.equal(layout.injected, 0); assert.equal(layout.scroll, true)
  assert.deepEqual(layout.lists, [2, 1])
  await page.getByRole('button', { name: '阅读', exact: true }).click()
  await page.screenshot({ path: join(artifacts, 'reading-with-card.png') })
  // Capture the actual component with a readable synthetic title for the README.
  // Keep the preceding long-title stress test and its evidence unchanged.
  await page.evaluate(() => {
    __paper.getField = __originalGetField
    const s = PaperMindSidebar.sessionFor(__paper)
    s.messages.pop() // Drop the long-answer stress entry from the README view.
    PaperMindSidebar.refresh(s)
  })
  const white = 'rgb(255, 255, 255)'
  const backgrounds = async (root, selectors) => root.evaluate((node, selectors) =>
    selectors.map(s => getComputedStyle(s ? node.querySelector(s) : node).backgroundColor), selectors)
  const readerBase = 'rgb(255, 254, 250)', readerGreen = 'rgb(54, 93, 75)'
  assert.deepEqual(await backgrounds(page.locator('.pmw'), ['', '.pmw-ask', '.pmw-primary']),
    [readerBase, 'rgba(120, 150, 129, 0.07)', readerGreen])
  assert.equal(await page.locator('.pmw-tabs [aria-current]').evaluate(el => getComputedStyle(el).borderBottomColor), readerGreen)
  await page.locator('.pmw').screenshot({ path: join(artifacts, 'readme-reading-card.png') })
  await page.evaluate(async () => {
    const old = PaperMindSidebar.sessionFor(__paper)
    await PaperMindWorkspace.persist(old)
    PaperMindSidebar.sessions.delete(old.key)
    PaperMindSidebar.syncWindow(window)
  })
  await page.getByRole('button', { name: '卡片 · 1', exact: true }).waitFor()
  assert.equal(await hint.count(), 0)
  // Saving an abstract must not borrow an unrelated selection, including after
  // reopening the paper or selecting another passage before saving it again.
  await page.evaluate(() => {
    const s = PaperMindSidebar.sessionFor(__paper)
    s.source = { text: 'Unrelated passage', page: __pdfApp.pdfViewer.currentPageNumber,
      attachmentKey: __attachment.key, libraryID: 1 }
    PaperMindSidebar.refresh(s)
  })
  await page.getByRole('button', { name: '读摘要', exact: true }).click()
  await page.getByRole('heading', { name: '摘要带读', exact: true }).nth(1).waitFor()
  const abstractCard = page.locator('article').filter({ has: page.getByRole('heading', { name: '摘要带读', exact: true }) }).last()
  await abstractCard.getByRole('button', { name: '存为卡片', exact: true }).click()
  await page.getByRole('button', { name: '卡片 · 2', exact: true }).waitFor()
  // The saved result shows a disabled state; still exercise a repeated capture.
  assert.equal(await abstractCard.getByRole('button', { name: '✓ 已存卡片', exact: true }).isDisabled(), true)
  await page.evaluate(async () => {
    const s = PaperMindSidebar.sessionFor(__paper)
    s.source.text = 'Another unrelated passage'
    await PaperMindWorkspace.capture(s, s.messages.filter(x => x.kind === 'read').at(-1))
  })
  assert.deepEqual(await page.evaluate(() => {
    const cards = PaperMindWorkspace.state(PaperMindSidebar.sessionFor(__paper)).cards
    return [cards.length, cards.at(-1).source]
  }), [2, null])
  await page.evaluate(async () => {
    const old = PaperMindSidebar.sessionFor(__paper)
    await PaperMindWorkspace.state(old).writeQueue
    PaperMindSidebar.sessions.delete(old.key)
    PaperMindSidebar.syncWindow(window)
  })
  await page.getByRole('button', { name: '卡片 · 2', exact: true }).click()
  await page.getByRole('heading', { name: '阅读卡片 · 2', exact: true }).waitFor()
  assert.equal(await page.locator('article.pmw-card').last().getByRole('button', { name: /^原文/ }).count(), 0)
  await page.screenshot({ path: join(artifacts, 'abstract-card-source.png') })
  // Answers appear while they stream; only the finished answer is kept.
  await page.evaluate(() => {
    window.__plainFetch = window.fetch
    window.fetch = async (url, options) => {
      const body = JSON.parse(options.body)
      if (!body.stream) return __plainFetch(url, options)
      __requests.push({ url, body, credentials: options.credentials, redirect: options.redirect })
      const encoder = new TextEncoder(); let step = 0
      const gate = new Promise(resolve => { window.__releaseStream = resolve })
      return { ok: true, headers: { get: () => 'text/event-stream' }, body: { getReader: () => ({ read: async () => {
        step++
        if (step === 1) return { value: encoder.encode('data: {"choices":[{"delta":{"content":"逐步出现的"}}]}\n\n'), done: false }
        if (step === 2) { await gate; return { value: encoder.encode('data: {"choices":[{"delta":{"content":"回答。"}}]}\n\ndata: [DONE]\n\n'), done: false } }
        return { done: true }
      } }) } }
    }
  })
  await page.getByRole('button', { name: '读当前页', exact: true }).click()
  await page.locator('[aria-busy="true"]').getByText('逐步出现的', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '停止', exact: true }).isVisible(), true)
  assert.equal(await page.evaluate(() => PaperMindSidebar.sessionFor(__paper).messages.at(-1).content.includes('逐步出现的')), false)
  await page.screenshot({ path: join(artifacts, 'streaming.png') })
  await page.evaluate(() => __releaseStream())
  await page.getByText('逐步出现的回答。', { exact: true }).waitFor()
  assert.equal(await page.locator('[aria-busy="true"]').count(), 0)
  assert.equal(await page.evaluate(() => PaperMindSidebar.sessionFor(__paper).messages.at(-1).content), '逐步出现的回答。')
  await page.evaluate(() => {
    window.fetch = async () => new Response('data: {"choices":[{"delta":{"content":"未写完的片段"}}]}\n\n',
      { headers: { 'Content-Type': 'text/event-stream' } })
  })
  const promptBox = page.getByRole('textbox', { name: '继续追问', exact: true })
  await promptBox.fill('断流后保留问题')
  await page.getByRole('button', { name: '发送', exact: true }).click()
  await page.getByText('回答未完成 · 未保存', { exact: true }).waitFor()
  assert.equal(await promptBox.inputValue(), '断流后保留问题')
  const partial = page.locator('article').filter({ hasText: '未写完的片段' })
  assert.equal(await partial.count(), 1)
  assert.equal(await partial.getByRole('button').count(), 0)
  assert.equal(await page.evaluate(() => PaperMindSidebar.sessionFor(__paper).messages.at(-1).content), '逐步出现的回答。')
  await page.evaluate(() => { window.fetch = __plainFetch })
  await page.getByRole('button', { name: '发送', exact: true }).click()
  await page.waitForFunction(() => !PaperMindSidebar.sessionFor(__paper).busy)
  assert.equal(await page.evaluate(() => PaperMindWorkspace.state(PaperMindSidebar.sessionFor(__paper)).streamTimer), null)
  assert.equal(await partial.count(), 0)
  assert.equal(await promptBox.inputValue(), '')
  // Readers with another translation add-on can hide the popup's translate button.
  await page.evaluate(() => {
    Zotero.Prefs.set = (key, value) => { const prior = Zotero.Prefs.get; Zotero.Prefs.get = (k, global) => k === key ? value : prior(k, global) }
  })
  const beforeSearch = await page.evaluate(() => [__requests.length, __files.size, __pdfReads])
  await page.getByRole('button', { name: '查记录' }).click()
  await page.getByText(/最近保存.*1 篇/).waitFor()
  const history = page.getByLabel('搜索个人库阅读记录')
  await history.fill('断流后保留问题')
  await history.press('Enter')
  await page.getByText(/找到 1 条/).waitFor()
  await page.getByText('断流后保留问题', { exact: true }).waitFor()
  await page.screenshot({ path: join(artifacts, 'memory.png') })
  await page.getByRole('button', { name:'查看上下文' }).click()
  await page.getByRole('button', { name:'返回结果' }).click()
  await page.getByText(/找到 1 条/).waitFor()
  await history.fill('找不到的关键词')
  await history.press('Enter')
  await page.getByText(/没有找到/).waitFor()
  await page.getByRole('button', { name:'返回阅读台' }).click()
  assert.deepEqual(await page.evaluate(() => [__requests.length, __files.size, __pdfReads]),beforeSearch)
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const provider = page.getByLabel('API 服务商', { exact: true })
  await provider.selectOption({ label: 'Google Gemini' })
  assert.equal(await page.getByLabel('API 基础地址').inputValue(), 'https://generativelanguage.googleapis.com/v1beta/openai')
  await page.screenshot({ path: join(artifacts, 'provider-sidebar.png') })
  const group = page.locator('#papermind-panel .pmw-sections')
  await group.getByText('Personal Agent').click()
  const reader = page.locator('#papermind-panel .pmw')
  const transparent = 'rgba(0, 0, 0, 0)', pine = 'rgb(47, 93, 75)', ink = 'rgb(28, 35, 32)'
  assert.deepEqual(await backgrounds(reader, ['', '.pmw-settings', '.pmw-sections [aria-current]']), [readerBase, transparent, white])
  const access = page.locator('.pmw-history-access')
  const toggleAccess = access.getByRole('switch', { name: '允许本地 Personal Agent 接入' })
  const scope = access.getByLabel('访问范围')
  assert.match(await access.innerText(), /通过 MCP 只读访问 Zotero 个人库中的研雀阅读记录/)
  assert.doesNotMatch(await access.textContent(), /codex|不能修改|试问|肺康复/i)
  assert.equal(await toggleAccess.isChecked(), false)
  assert.match(await access.innerText(), /发送至云端/)
  assert.doesNotMatch(await access.innerText(), /保持 Zotero 运行/)
  await access.locator('summary').click()
  assert.match(await access.innerText(), /保持 Zotero 运行/)
  assert.match(await access.innerText(), /无法收回/)
  await scope.selectOption('cards')
  assert.equal(await scope.inputValue(), 'cards')
  await access.locator('summary').click()
  await page.evaluate(() => {
    const values = new Map(), get = Zotero.Prefs.get
    Zotero.Prefs.get = key => values.has(key) ? values.get(key) : get(key)
    Zotero.Prefs.set = (k, v) => values.set(k, v)
  })
  await toggleAccess.click()
  await access.locator('[aria-checked=true]').waitFor()
  assert.equal(await scope.isDisabled(), true)
  assert.match(await access.locator('label').getAttribute('title'), /调整访问范围前需关闭接入/)
  assert.equal(await page.evaluate(() => PaperMindMemory.active.scope), 'cards')
  await access.screenshot({ path: join(artifacts, 'memory-settings.png') })
  assert.equal(await access.evaluate(node => node.scrollWidth <= node.clientWidth), true)
  await access.getByText('尚未收到查询').waitFor()
  await page.evaluate(async () => {
    const { port, token } = JSON.parse(__files.get(PaperMindMemory.sessionPath()))
    const api = new (Zotero.Server.Endpoints[PaperMindMemory.path])()
    const headers = { host: '127.0.0.1:' + port, authorization: 'Bearer ' + token }
    await api.init({ headers, data: { op: 'recent', limit: 1 } })
  })
  await access.getByText('最近一次查询成功').waitFor()
  await page.locator('#papermind-panel').screenshot({ path: join(artifacts, 'settings-sidebar.png') })
  await toggleAccess.press('Space')
  await access.locator('[aria-checked=false]').waitFor()
  assert.equal(await scope.isEnabled(), true)
  assert.equal(await scope.inputValue(), 'cards')
  await scope.selectOption('discussions')
  assert.equal(await scope.inputValue(), 'discussions')
  assert.equal(await page.evaluate(() => PaperMindMemory.active), null)
  await page.evaluate(() => { window.__oldPort = Zotero.Server.port; Zotero.Server.port = 0 })
  await toggleAccess.click()
  await access.getByRole('alert').filter({ hasText:'未能更新查询权限' }).waitFor()
  assert.equal(await toggleAccess.isChecked(), false)
  assert.equal(await scope.inputValue(), 'discussions')
  await page.evaluate(() => { Zotero.Server.port = window.__oldPort })
  await group.getByText('阅读数据').click()
  await page.getByText('恢复本篇阅读记录', { exact: true }).waitFor()
  await page.locator('#papermind-panel').screenshot({ path: join(artifacts, 'settings-data-sidebar.png') })
  await group.getByText('模型连接').click()
  assert.equal(await provider.inputValue(), 'https://generativelanguage.googleapis.com/v1beta/openai')
  await group.getByText('划词与卡片').click()
  const translateToggle = page.getByRole('checkbox', { name: /显示「翻译」按钮/ })
  assert.equal(await translateToggle.isChecked(), true)
  await translateToggle.uncheck()
  assert.equal(await page.evaluate(() => PaperMindSidebar.showPopupTranslate()), false)
  await page.evaluate(() => {
    const box = document.createElement('div'); box.id = 'selection-2'; document.body.appendChild(box)
    PaperMindSidebar.selectionPopup({ reader: __reader, doc: document, params: { annotation: { text: 'Another local text.', position: { pageIndex: 2 } } }, append: node => box.appendChild(node) })
  })
  assert.deepEqual(await page.locator('#selection-2 button').allTextContents(), ['精读这段', '带入追问', '存为卡片'])
  // An excerpt card keeps its translation, so it is not lost when the popup closes.
  await page.locator('#selection-2').getByRole('button', { name: '存为卡片', exact: true }).click()
  await page.getByRole('button', { name: '卡片 · 3', exact: true }).click()
  await page.locator('article.pmw-card').filter({ hasText: 'Another local text.' }).getByText('另一段本地文字。', { exact: true }).waitFor()
  await page.evaluate(() => { const content = document.querySelector('.pmw-scroll'); content.scrollTop = content.scrollHeight })
  await page.screenshot({ path: join(artifacts, 'card-translation.png') })
  // Zotero's Settings window lists the plugin with the same AI form and switches.
  await page.evaluate(() => {
    const host = document.createElement('div'); host.id = 'prefs-host'
    host.style.cssText = 'position:fixed;inset:40px 0 0 0;z-index:20;background:#f3f3f4;padding:20px;overflow:auto'
    document.body.appendChild(host); PaperMindWorkspace.renderPreferences(host)
  })
  await page.locator('#prefs-host').getByRole('heading', { name: '连接个人 AI', exact: true }).waitFor()
  const prefs = page.locator('#prefs-host')
  await prefs.getByLabel('API 服务商').selectOption({ label: 'DeepSeek' })
  assert.equal(await prefs.getByLabel('API 基础地址').inputValue(), 'https://api.deepseek.com')
  assert.equal(await prefs.locator('.pmw-selection input[type=checkbox]').count(), 2)
  const automatic = prefs.getByLabel('自动更新')
  await prefs.getByText('试用版', { exact:true }).waitFor()
  assert.equal(await page.evaluate(() => __automaticChecks), 1)
  assert.equal(await automatic.isChecked(), true)
  await automatic.uncheck()
  assert.equal(await page.evaluate(() => __auto), false)
  await page.evaluate(() => { PaperMind.lastCheck = null; PaperMindWorkspace.renderPreferences(document.querySelector('#prefs-host')) })
  assert.equal(await automatic.isChecked(), false)
  assert.equal(await page.evaluate(() => __automaticChecks), 1)
  await automatic.check()
  await prefs.getByText('试用版', { exact:true }).waitFor()
  assert.equal(await page.evaluate(() => __automaticChecks), 2)
  await prefs.locator('.pmw-sections').getByText('阅读数据').click()
  const records = prefs.locator('.pmw-records')
  const exportNotes = records.getByRole('button', { name:'导出笔记', exact:true })
  await exportNotes.waitFor()
  assert.equal(await records.getByLabel('选择文献').inputValue(), 'PAPER123')
  assert.equal(await records.locator('.pmw-count').first().innerText(), '3')
  assert.deepEqual(await backgrounds(prefs.locator('.pmw-prefs'), ['', '.pmw-settings', '.pmw-choices label:has(:checked)']), [transparent, transparent, 'rgb(246, 250, 247)'])
  await prefs.locator('.pmw-prefs').screenshot({ path: join(artifacts, 'settings-data.png') })
  await prefs.evaluate(node => { node.style.width = '338px' })
  assert.equal(await records.evaluate(node => node.scrollWidth <= node.clientWidth), true)
  await prefs.evaluate(node => { node.style.width = '' })
  const types = records.locator('.pmw-choices input:enabled')
  for (const field of await types.all()) await field.uncheck()
  assert.equal(await exportNotes.isDisabled(), true)
  assert.equal(await records.getByLabel('附卡片译文').isDisabled(), true)
  await types.first().check()
  await records.getByLabel('导出格式').selectOption('txt')
  await page.evaluate(() => {
    window.ChromeUtils = { importESModule: () => ({ FilePicker: class {
      init() { this.returnCancel = 1 } appendFilter() {} async show() { this.file = this.defaultString; return 0 }
    } }) }
    IOUtils.writeUTF8 = async (name, value) => { window.__export = { name, value } }
  })
  await exportNotes.click()
  await records.getByText('已导出阅读笔记。').waitFor()
  const note = await page.evaluate(() => __export)
  assert.equal(note.name, 'litfinch-PAPER123.txt')
  assert.match(note.value, /另一段本地文字。/)
  assert.doesNotMatch(note.value, /带读与问答|^##|断流后保留问题/m)
  await prefs.locator('.pmw-sections').getByText('模型连接').click()
  await page.screenshot({ path: join(artifacts, 'zotero-settings-pane.png') })
  assert.equal(await prefs.locator('.pmw-version').innerText(), 'v' + manifest.version)
  await page.evaluate(() => {
    window.__opened = []
    Zotero.launchURL = url => __opened.push(url)
    window.__checks = window.__managerCommands = 0
    PaperMind.checkRelease = async () => {
      ++__checks
      if (__checks === 1) throw new Error('offline')
      if (__checks === 2) return { version: '0.10.4', order: -1 }
      if (__checks === 3) return { version: PaperMind.version, order: 0 }
      return { version: '1.0.0', order: 1, available: true }
    }
    const menu = document.createElement('div')
    menu.id = 'menu_addons'
    menu.doCommand = () => { ++__managerCommands }
    document.body.appendChild(menu)
  })
  const check = prefs.getByRole('button', { name: '检查更新', exact: true })
  const release = prefs.locator('.pmw-release')
  assert.doesNotMatch(await prefs.locator('.pmw-brand').innerText(), /研雀/)
  assert.equal(await check.textContent(), '')
  assert.equal(await check.getAttribute('title'), '检查更新')
  await check.locator('svg[aria-hidden=true]').waitFor()
  const manage = prefs.getByRole('button', { name: '在 Zotero 中更新', exact: true })
  await check.click()
  await prefs.getByText(/检查失败/).waitFor()
  assert.equal(await release.locator('svg').count(), 0)
  await manage.click()
  assert.equal(await page.evaluate(() => __managerCommands), 1)
  await check.click()
  await prefs.getByText('当前版本高于最新稳定版 v0.10.4').waitFor()
  assert.equal(await release.innerText(), '试用版')
  assert.equal(await manage.count(), 0)
  assert.equal(await release.locator('svg').count(), 0)
  assert.equal(await prefs.locator('.pmw-models').evaluate(el =>
    el.querySelector('h3').getBoundingClientRect().left === el.querySelector('.pmw-intro').getBoundingClientRect().left), true)
  await prefs.locator('.pmw-prefs').screenshot({ path: join(artifacts, 'settings-models.png') })
  await prefs.locator('.pmw-sections').getByText('Personal Agent', { exact: true }).click()
  const prefsAccess = prefs.locator('.pmw-history-access')
  const prefsToggle = prefsAccess.getByRole('switch', { name: '允许本地 Personal Agent 接入' })
  assert.equal(await prefsAccess.getByLabel('访问范围').inputValue(), 'all')
  assert.equal(await prefsToggle.isChecked(), false)
  assert.match(await prefsAccess.innerText(), /通过 MCP 只读访问 Zotero 个人库中的研雀阅读记录/)
  assert.doesNotMatch(await prefsAccess.textContent(), /codex|不能修改|试问|肺康复/i)
  await prefsToggle.click()
  await prefsAccess.locator('[aria-checked=true]').waitFor()
  await prefsAccess.screenshot({ path: join(artifacts, 'reading-access.png') })
  await prefs.locator('.pmw-prefs').screenshot({ path: join(artifacts, 'settings-agent.png') })
  const navigation = await prefs.locator('.pmw-settings').evaluate(el => {
    const nav = el.querySelector('.pmw-sections'), current = nav.querySelector('[aria-current]')
    const panel = el.querySelector('.pmw-pages')
    return {
      vertical: getComputedStyle(nav).flexDirection === 'column',
      onLeft: nav.getBoundingClientRect().right <= panel.getBoundingClientRect().left,
      active: getComputedStyle(current).backgroundColor,
      icon: getComputedStyle(current.querySelector('svg')).stroke,
      toggle: getComputedStyle(panel.querySelector('.pmw-access-switch')).backgroundColor,
    }
  })
  assert.deepEqual(navigation, { vertical: true, onLeft: true, active: white, icon: pine, toggle: pine })
  // A preference pane in the same document must not recolor the reader.
  assert.deepEqual(await backgrounds(reader, ['', '.pmw-primary']), [readerBase, readerGreen])
  await prefs.evaluate(node => { node.style.width = '550px'; node.style.background = '#f3f3f4' })
  await prefs.locator('.pmw-prefs').screenshot({ path: join(artifacts, 'settings-reference.png') })
  assert.equal(await prefs.locator('.pmw-sections').evaluate(el => getComputedStyle(el).display), 'grid')
  await prefs.evaluate(node => { node.style.width = '' })
  await page.emulateMedia({ colorScheme: 'dark' })
  await prefs.evaluate(node => node.style.background = '#1e2228')
  assert.deepEqual(await backgrounds(prefs.locator('.pmw-prefs'), ['', '.pmw-settings', '.pmw-sections [aria-current]']), [transparent, transparent, 'rgba(255, 255, 255, 0.094)'])
  assert.deepEqual(await backgrounds(reader, ['', '.pmw-primary']), ['rgb(36, 42, 38)', 'rgb(74, 117, 89)'])
  await prefs.locator('.pmw-prefs').screenshot({ path: join(artifacts, 'settings-agent-dark.png') })
  await page.emulateMedia({ colorScheme: 'light' })
  await prefs.evaluate(node => { node.style.background = '#f3f3f4'; node.style.width = '282px' })
  assert.equal(await prefs.locator('.pmw-settings').evaluate(el => el.scrollWidth <= el.clientWidth), true)
  await prefsToggle.click()
  await prefsAccess.locator('[aria-checked=false]').waitFor()
  await check.click()
  await prefs.getByText('最新', { exact:true }).waitFor()
  await release.locator('svg[aria-hidden=true]').waitFor()
  assert.equal(await release.getAttribute('data-state'), 'latest')
  assert.equal(await manage.count(), 0)
  assert.equal(await release.evaluate(el => el.closest('.pmw-settings').scrollWidth <= el.closest('.pmw-settings').clientWidth), true)
  await prefs.evaluate(node => { node.style.width = '550px' })
  await prefs.locator('.pmw-brand').screenshot({ path: join(artifacts, 'settings-header-latest.png') })
  await prefs.evaluate(node => { node.style.width = '282px' })
  await check.click()
  await prefs.getByText('新版 v1.0.0').waitFor()
  assert.equal(await release.locator('svg').count(), 0)
  assert.equal(await page.evaluate(() => __managerCommands), 1)
  const settings = prefs.locator('.pmw-settings')
  assert.equal(await settings.evaluate(el => el.scrollWidth <= el.clientWidth), true)
  await prefs.locator('.pmw-prefs').screenshot({ path: join(artifacts, 'settings-update-narrow.png') })
  await prefs.evaluate(node => { node.style.width = '550px' })
  await prefs.locator('.pmw-prefs').screenshot({ path: join(artifacts, 'settings-update.png') })
  await manage.click()
  assert.equal(await page.evaluate(() => __managerCommands), 2)
  assert.equal(await prefs.locator('.pmw-version').innerText(), 'v' + manifest.version)
  assert.match(await prefs.locator('.pmw-update').innerText(), /齿轮菜单.*检查更新/)
  assert.doesNotMatch(await settings.innerText(), /已更新|更新中|更新至/)
  await page.locator('#menu_addons').evaluate(el => el.remove())
  await manage.click()
  await prefs.getByText(/请打开 Zotero 的「工具 → 插件」/).waitFor()
  assert.equal(await page.evaluate(() => __managerCommands), 2)
  assert.equal(await check.isEnabled(), true)
  const feedback = prefs.locator('.pmw-about').getByRole('group', { name: '帮助改进 LitFinch' })
  assert.deepEqual(await feedback.locator('button').allTextContents(), ['功能建议', '反馈问题'])
  assert.equal(await prefs.locator('.pmw-suggest').count(), 0)
  assert.equal(await prefs.locator('.pmw-sections [aria-current]').evaluate(node => getComputedStyle(node).color), ink)
  assert.doesNotMatch(await prefs.innerText(), /希望研雀增加|帮助改进|Help improve|分享功能|使用统计|允许分享/)
  for (const text of ['GitHub', '使用文档', '功能建议', '反馈问题', '更新日志']) await prefs.getByText(text, { exact: true }).click()
  assert.deepEqual(await page.evaluate(() => __opened), ['', '#readme', '/issues/new?template=feature.yml', '/issues/new?template=bug.yml', '/releases'].map(p => manifest.homepage_url + p))
  await page.evaluate(() => document.getElementById('prefs-host').remove())
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  assert.equal(await page.locator('#zotero-context-pane').isVisible(), true)
  await page.evaluate(() => PaperMindSidebar.destroy())
  assert.equal(await page.locator('#papermind-panel').count(), 0)
  assert.deepEqual(errors, [])
  await assertPersonalTransport(page)
  console.log(JSON.stringify({ ok: true, nativeZotero: false, artifacts, checks: ['timeline','dictation-focus','start-hint','missing-abstract','missing-pdf','no-automatic-request','narrow-dark-layout','retry-from-start','local-pdf-context','page-follow','selection','guide','cards','board-note','quiz','chat','storage-reload','abstract-card-source','fixed-composer','safe-text','inline-edit','menu-state','list-markdown','translate-toggle','streaming','interrupted-stream','coverage','card-translation','settings-pane','native-plugin-manager','cleanup'] }))
} finally { await browser.close() }
