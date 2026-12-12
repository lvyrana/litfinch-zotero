import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const UID = '11111111-1111-4111-8111-111111111111'
const NEXT_UID = '22222222-2222-4222-8222-222222222222'
const BASE = 'https://first.example.test'

function fixture() {
  const prefs = new Map([
    ['extensions.papermind.baseURL', BASE],
    ['extensions.papermind.uid', UID],
    ['extensions.papermind.configVersion', 3],
  ])
  const requests = [], urls = [], alerts = []
  const sandbox = { URL, Components: {}, Services: { prompt: { confirmCheck: (win, title, text, label, pdf) => { pdf.value = true; return true }, alert: (...args) => alerts.push(args.at(-1)) } },
    Zotero: { Prefs: { get: key => prefs.get(key), set: (key, value) => prefs.set(key, value) },
      debug() {}, getMainWindows: () => [], launchURL: url => urls.push(url) } }
  vm.createContext(sandbox)
  for (const file of ['bootstrap.js', 'account.js']) {
    vm.runInContext(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), sandbox)
  }
  const item = { isAttachment: () => false, isRegularItem: () => true,
    getCreators: () => [], getField: field => field === 'title' ? 'Synthetic paper' : '',
    getBestAttachment: async () => ({ attachmentContentType: 'application/pdf', getFilePathAsync: async () => '/synthetic.pdf' }) }
  const win = { URL, AbortController, setTimeout, clearTimeout, FormData, Blob, crypto: { randomUUID: () => NEXT_UID },
    ZoteroPane: { getSelectedItems: () => [item] }, IOUtils: { read: async () => new Uint8Array([37, 80, 68, 70, 45]) },
    fetch: async (url, options) => { requests.push({ url, options }); return { ok: true, status: 200, json: async () => url.endsWith('/file-storage') ? { mode: 'server' } : { id: 7 } } } }
  sandbox.Zotero.getActiveZoteroPane = () => win.ZoteroPane
  return { pm: sandbox.PaperMind, account: sandbox.PaperMindAccount, services: sandbox.Services, prefs, requests, urls, alerts, item, win }
}

test('remote HTTP links and deceptive loopback names are rejected', () => {
  const f = fixture()
  for (const base of ['http://example.test', 'http://192.168.1.20', 'http://localhost.example.test',
    'http://127.0.0.1.example.test', 'ftp://localhost', 'https://user:password@example.test']) {
    assert.throws(() => f.pm.parsePersonalLink(f.win, `${base}/?uid=${UID}`))
  }
})

test('HTTPS self-hosting and explicit loopback HTTP remain usable', () => {
  const f = fixture()
  for (const base of ['https://selfhost.example.test', 'http://localhost:8000', 'http://127.0.0.1:8000',
    'http://[::1]:8000', 'http://127.1:8000']) {
    assert.equal(f.pm.parsePersonalLink(f.win, `${base}/?uid=${UID}`).base, new URL(base).origin)
  }
})

test('unsafe stored preferences remain editable but cannot send an import or auth request', async () => {
  const f = fixture()
  f.prefs.set(f.pm.PREF_BASE, 'http://remote.example.test')
  assert.equal(f.pm.getBaseURL(), 'http://remote.example.test')
  await f.pm.openSelected(f.win, { web: true })
  await assert.rejects(f.account.request(f.win, f.pm.getBaseURL(), 'device/start', {}), /HTTPS/)
  assert.equal(f.requests.length, 0)
  assert.equal(f.urls.length, 0)
  assert.ok(f.alerts.some(message => message.includes('HTTPS')))
  assert.throws(() => f.pm.requestHeaders(), /HTTPS/)
  await f.account.start(f.win)
  assert.equal(f.account.starting, false)
  assert.match(f.account.status, /HTTPS/)
  assert.equal(f.requests.length, 0)
})

for (const phase of ['metadata', 'attachment', 'upload']) {
  for (const change of ['origin', 'uid', 'token']) {
    test(`connection ${change} change during ${phase} stops stale upload and navigation`, async () => {
      const f = fixture()
      let account = change === 'token' ? { token: 'synthetic-before', account: { data_uid: UID } } : null
      f.pm.account = { record: () => account }
      const switchConnection = () => {
        if (change === 'origin') f.prefs.set(f.pm.PREF_BASE, 'https://second.example.test')
        if (change === 'uid') f.prefs.set(f.pm.PREF_UID, NEXT_UID)
        if (change === 'token') account = { token: 'synthetic-after', account: { data_uid: UID } }
      }
      f.win.fetch = async (url, options) => {
        f.requests.push({ url, options })
        if (phase === 'upload' && url.endsWith('/pdf')) switchConnection()
        return { ok: true, status: 200, json: async () => {
          if (phase === 'metadata') switchConnection()
          return url.endsWith('/file-storage') ? { mode: 'server' } : { id: 7 }
        } }
      }
      f.win.IOUtils.read = async () => {
        if (phase === 'attachment') switchConnection()
        return new Uint8Array([37, 80, 68, 70, 45])
      }
      await f.pm.openSelected(f.win, { web: true })
      assert.equal(f.requests.length, phase === 'upload' ? 3 : 1)
      for (const { options } of f.requests) {
        assert.equal(options.headers['X-User-ID'], UID)
        assert.notEqual(options.headers.Authorization, 'Bearer synthetic-after')
      }
      assert.equal(f.urls.length, 0)
      assert.ok(f.alerts.some(message => message.includes('本次导入已停止')))
    })
  }
}

test('ordinary import and PDF-error fallback keep the same connection credentials', async () => {
  for (const pdfError of [false, true]) {
    const f = fixture()
    if (pdfError) f.win.IOUtils.read = async () => { throw new Error('Synthetic attachment read failure') }
    await f.pm.openSelected(f.win, { web: true })
    assert.equal(f.requests.length, pdfError ? 1 : 3)
    assert.equal(f.urls.length, 1)
    assert.equal(f.urls[0], `${BASE}/paper/7?library=1&uid=${UID}`)
    for (const { options } of f.requests) {
      assert.equal(options.redirect, 'error')
      assert.equal(options.credentials, 'omit')
      assert.equal(options.headers['X-User-ID'], UID)
    }
    assert.equal(f.alerts.length, pdfError ? 1 : 0)
    if (pdfError) assert.match(f.alerts[0], /文献信息已保存，PDF 未上传/)
  }
})

test('unchanged account import uses its captured token and keeps credentials out of the browser URL', async () => {
  const f = fixture()
  f.pm.account = { record: () => ({ token: 'synthetic-account-session', account: { data_uid: UID } }) }
  await f.pm.openSelected(f.win, { web: true })
  assert.equal(f.requests.length, 3)
  assert.deepEqual(f.urls, [`${BASE}/paper/7?library=1`])
  for (const { options } of f.requests) assert.equal(options.headers.Authorization, 'Bearer synthetic-account-session')
  assert.deepEqual(f.alerts, [])
})

test('reading a paper stays local with an existing or stale self-hosted address', async () => {
  for (const base of [BASE, 'http://remote.example.test', 'https://papermindapp.com']) {
    const f = fixture()
    f.prefs.set(f.pm.PREF_BASE, base)
    let focused = 0
    f.pm.sidebar = { focusPane: () => focused++ }
    f.services.prompt.confirmCheck = () => assert.fail('Local reading must never start an import')
    await f.pm.openSelected(f.win)
    assert.deepEqual([focused, f.requests.length, f.urls.length, f.alerts.length], [1, 0, 0, 0])
  }
})

test('explicit import confirms destination and paper, with PDF off by default', async () => {
  for (const proceed of [false, true]) {
    const f = fixture()
    let prompted = 0, attachmentReads = 0
    f.item.getBestAttachment = async () => { attachmentReads++ }
    f.services.prompt.confirmCheck = (win, title, text, label, pdf) => {
      prompted++
      assert.ok(text.includes(BASE))
      assert.match(text, /Synthetic paper/)
      assert.match(label, /PDF/)
      assert.equal(pdf.value, false)
      return proceed
    }
    await f.pm.openSelected(f.win, { web: true })
    assert.deepEqual([prompted, attachmentReads, f.requests.length, f.urls.length], [1, 0, +proceed, +proceed])
  }
})

test('changing connections inside the import prompt cancels before sending metadata', async () => {
  const f = fixture()
  f.services.prompt.confirmCheck = () => { f.prefs.set(f.pm.PREF_BASE, 'https://other.example.test'); return true }
  await f.pm.openSelected(f.win, { web: true })
  assert.equal(f.requests.length, 0)
  assert.match(f.alerts.at(-1), /本次导入已停止/)
})

test('without a configured self-hosted base the reading entry stays in Zotero and web entry makes no request', async () => {
  const f = fixture()
  let focused = 0
  f.prefs.set(f.pm.PREF_BASE, '')
  f.pm.sidebar = { focusPane: () => focused++ }
  await f.pm.openSelected(f.win)
  assert.deepEqual([focused, f.requests.length, f.urls.length], [1, 0, 0])
  await f.pm.openSelected(f.win, { web: true })
  assert.equal(focused, 1)
  assert.equal(f.requests.length, 0)
  assert.equal(f.urls.length, 0)
  assert.match(f.alerts.at(-1), /尚未配置自建服务地址/)
})

test('the web entry explains the browser login step when a self-hosted site is not yet configured', async () => {
  const f = fixture()
  f.prefs.set(f.pm.PREF_LOCAL_ONLY, true)
  let started = 0
  f.pm.account = { record: () => null, start: async () => { started++; f.pm.account.pending = { code: 'ABCDEF123456' } } }
  assert.equal(f.pm.isConfigured(), false)
  await f.pm.openSelected(f.win, { web: true })
  assert.equal(started, 1)
  assert.equal(f.requests.length, 0)
  assert.match(f.alerts.at(-1), /需要先登录研雀账号.*ABCDEF123456[\s\S]*再点一次「导入到自建服务」/)
  f.pm.account = { record: () => null, status: '登录服务不可用', start: async () => {} }
  await f.pm.openSelected(f.win, { web: true })
  assert.match(f.alerts.at(-1), /网页端登录未能开始：登录服务不可用/)
})

test('self-hosted web entry retains device UID import without starting account login', async () => {
  const f = fixture()
  f.pm.account = { record: () => null, start: async () => assert.fail('Self-hosted device import must not start login') }
  await f.pm.openSelected(f.win, { web: true })
  assert.equal(f.requests.length, 3)
  assert.deepEqual(f.urls, [`${BASE}/paper/7?library=1&uid=${UID}`])
  assert.ok(f.requests.every(({ options }) => options.headers['X-User-ID'] === UID && !options.headers.Authorization))
})

test('a refusal from the site shows its own reason without a misleading network hint', async () => {
  const f = fixture()
  f.win.fetch = async (url, options) => { f.requests.push({ url, options })
    return { ok: false, status: 410, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ detail: '公共 AI 额度与云端新增内容已停用。' }) } }
  await f.pm.openSelected(f.win, { web: true })
  assert.match(f.alerts.at(-1), /^发送失败：保存文献失败（HTTP 410：公共 AI 额度与云端新增内容已停用。）$/)
  f.win.fetch = async () => { throw new TypeError('NetworkError') }
  await f.pm.openSelected(f.win, { web: true })
  assert.match(f.alerts.at(-1), /请检查网络/)
})

test('the web entry stays hidden unless its pref is on; menu items are added once and removed on shutdown', () => {
  const f = fixture(), nodes = new Map()
  const make = () => ({ setAttribute(key, value) { this[key] = value }, addEventListener() {}, remove() { nodes.delete(this.id) },
    appendChild(child) { nodes.set(child.id, child) } })
  const doc = { getElementById: id => id === 'zotero-itemmenu' || id === 'menu_ToolsPopup' ? make() : nodes.get(id) || null, createXULElement: make }
  f.pm.addToWindow({ document: doc }); f.pm.addToWindow({ document: doc })
  assert.deepEqual([...nodes.values()].map(x => x.label), ['用研雀精读', '研雀连接设置…'])
  f.pm.removeFromWindow({ document: doc })
  assert.equal(nodes.size, 0)
  f.prefs.set(f.pm.PREF_WEB_ENTRY, true)
  f.pm.addToWindow({ document: doc })
  assert.deepEqual([...nodes.values()].map(x => x.label), ['用研雀精读', '导入到自建服务', '研雀连接设置…'])
  f.pm.removeFromWindow({ document: doc })
  assert.equal(nodes.size, 0)
})

for (const confirmed of [false, true]) {
  test(`unsafe saved account can ${confirmed ? 'disconnect locally after confirmation' : 'decline local disconnect without losing credentials'}`, async () => {
    const f = fixture(), unsafeBase = 'http://remote.example.test', confirmations = [], removed = []
    const record = { token: 'synthetic-old-http-session', account: { data_uid: UID } }
    f.prefs.set(f.pm.PREF_BASE, unsafeBase)
    f.pm.account = f.account
    f.account.cached.set(unsafeBase, record)
    f.services.logins = { findLogins: () => [record], removeLogin: login => removed.push(login) }
    f.services.prompt.confirm = (...args) => { confirmations.push(args.at(-1)); return confirmed }
    await f.account.logout(f.win)
    assert.equal(f.requests.length, 0)
    assert.equal(confirmations.length, 1)
    assert.match(confirmations[0], /远端会话.*未撤销/)
    assert.equal(removed.length, confirmed ? 1 : 0)
    assert.equal(f.account.record(unsafeBase), confirmed ? null : record)
    assert.equal(f.pm.getUid(), confirmed ? NEXT_UID : UID)
    if (confirmed) {
      let prompts = 0
      f.services.prompt.prompt = () => { prompts++; return false }
      await f.pm.promptSettings(f.win)
      assert.equal(prompts, 1)
      assert.match(f.account.status, /远端会话未撤销/)
    }
  })
}
