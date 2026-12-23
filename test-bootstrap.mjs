// Copyright (C) 2026 lvyrana
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const prefs = new Map()
const sandbox = {
  Components: {},
  Services: { prompt: {} },
  Zotero: {
    Prefs: {
      get(key) {
        return prefs.get(key)
      },
      set(key, value) {
        prefs.set(key, value)
      },
    },
    debug() {},
    getMainWindows() {
      return []
    },
  },
  URL,
  encodeURIComponent,
}

vm.createContext(sandbox)
vm.runInContext(
  fs.readFileSync(new URL('./bootstrap.js', import.meta.url), 'utf8'),
  sandbox,
)

const PaperMind = sandbox.PaperMind
const validUid = '123e4567-e89b-42d3-a456-426614174000'
const win = {
  URL,
}

test('defaults to no hardcoded remote server URL', () => {
  assert.equal(PaperMind.DEFAULT_BASE, '')
  assert.equal(PaperMind.getBaseURL(), '')
})

test('parses the personal link into origin and UUID v4', () => {
  assert.deepEqual(
    { ...PaperMind.parsePersonalLink(win, `https://selfhost.example.test/?uid=${validUid}`) },
    { base: 'https://selfhost.example.test', uid: validUid },
  )
})

test('rejects a link without a valid UUID v4', () => {
  assert.throws(
    () => PaperMind.parsePersonalLink(win, 'https://selfhost.example.test/?uid=123'),
    /设备 ID/,
  )
})

test('uses only the device header after configuration', () => {
  prefs.set(PaperMind.PREF_BASE, 'https://selfhost.example.test')
  prefs.set(PaperMind.PREF_UID, validUid)
  prefs.set(PaperMind.PREF_CONFIG_VERSION, PaperMind.CONFIG_VERSION)

  assert.equal(PaperMind.isConfigured(), true)
  assert.deepEqual(
    { ...PaperMind.requestHeaders() },
    { 'X-User-ID': validUid },
  )
})

test('migrates v0.2 configuration without making the user reconnect', () => {
  prefs.set(PaperMind.PREF_BASE, 'https://selfhost.example.test')
  prefs.set(PaperMind.PREF_UID, validUid)
  prefs.set(PaperMind.LEGACY_PREF_USERNAME, 'papermind')
  prefs.set(PaperMind.LEGACY_PREF_PASSWORD, 'old-secret')
  prefs.set(PaperMind.PREF_CONFIG_VERSION, 2)

  assert.equal(PaperMind.migrateLegacyConfig(), true)
  assert.equal(prefs.get(PaperMind.LEGACY_PREF_USERNAME), '')
  assert.equal(prefs.get(PaperMind.LEGACY_PREF_PASSWORD), '')
  assert.equal(prefs.get(PaperMind.PREF_CONFIG_VERSION), 3)
  assert.equal(PaperMind.isConfigured(), true)
})

test('opens Zotero imports explicitly as saved library papers', () => {
  assert.equal(
    PaperMind.buildReadingUrl('https://selfhost.example.test', 42, validUid),
    `https://selfhost.example.test/paper/42?library=1&uid=${validUid}`,
  )
})

function releaseFixture(version = '0.10.5pre5') {
  const installed = { id: PaperMind.pluginID, version }
  const updates = { addons: { [installed.id]: { updates: [] } } }
  const received = []
  const clients = {
    getAddonByID: async id => id === installed.id ? installed : null,
    getInstallForURL: async (url, { hash }) => {
      received.push({ url, hash })
      const item = {
        addon: clients.download,
        addListener(listener) { item.listener = listener },
        cancel() { clients.cancelled = true },
        async install() {
          if (!item.listener.onDownloadEnded(item)) throw new Error('cancelled')
          Object.assign(installed, item.addon)
        },
      }
      return item
    },
  }
  const ctx = vm.createContext({
    Services: { vc: { compare: (a, b) => a.localeCompare(b.replace('*', '999'), 'en', {numeric:true}) } },
    ChromeUtils: { importESModule: () => ({ AddonManager: clients }) },
    Zotero: { version: '10.0.10' },
  })
  vm.runInContext(fs.readFileSync(new URL('./bootstrap.js', import.meta.url), 'utf8'), ctx)
  const plugin = ctx.PaperMind
  plugin.version = version
  const release = next => {
    clients.download = { id: installed.id, version: next, isCompatible: true }
    const entry = { version: next, update_hash: 'sha256:' + 'a'.repeat(64),
      update_link: plugin.repository + '/releases/download/v' + next + '/papermind-connector.xpi',
      applications: { zotero: { strict_min_version: '6.999', strict_max_version: '10.*' } } }
    updates.addons[installed.id].updates = [entry]
    return entry
  }
  return { installed, clients, received, release, updates, plugin, ctx }
}

test('automatic updates respect Zotero settings and only change this plugin on explicit action', async () => {
  const f = releaseFixture()
  Object.assign(f.clients, {
    updateEnabled: true, autoUpdateDefault: true, PERM_CAN_UPGRADE: 8, AUTOUPDATE_ENABLE: 2, AUTOUPDATE_DISABLE: 0,
    shouldAutoUpdate: addon => addon.applyBackgroundUpdates === 1
      ? f.clients.autoUpdateDefault : addon.applyBackgroundUpdates === 2,
  })
  f.installed.permissions = 8
  f.installed.applyBackgroundUpdates = 1
  assert.equal((await f.plugin.autoUpdates()).enabled, true)
  assert.equal(f.installed.applyBackgroundUpdates, 1)
  assert.equal((await f.plugin.autoUpdates(false)).enabled, false)
  assert.equal(f.installed.applyBackgroundUpdates, 0)
  assert.equal(f.clients.autoUpdateDefault, true)
  assert.equal((await f.plugin.autoUpdates(true)).enabled, true)
  assert.equal(f.installed.applyBackgroundUpdates, 2)
  f.clients.updateEnabled = false
  assert.deepEqual({ ...await f.plugin.autoUpdates(false) }, { enabled: false, locked: true })
  assert.equal(f.installed.applyBackgroundUpdates, 2)
  assert.equal(f.clients.updateEnabled, false)
  f.clients.updateEnabled = true
  f.installed.permissions = 0
  assert.equal((await f.plugin.autoUpdates(false)).locked, true)
  assert.equal(f.installed.applyBackgroundUpdates, 2)
  f.installed.version = '2.0.0'
  await assert.rejects(f.plugin.autoUpdates(true), /无法读取/)
  assert.equal(f.received.length, 0)
})

test('settings share an in-flight update check, cache success and allow an immediate manual retry', async () => {
  const { plugin } = releaseFixture()
  let n = 0
  plugin.checkRelease = async () => ({ n: ++n })
  const [a, b] = await Promise.all([plugin.latestRelease(), plugin.latestRelease()])
  assert.equal(a, b)
  assert.equal((await plugin.latestRelease()).n, 1)
  assert.equal((await plugin.latestRelease(null, true)).n, 2)
  plugin.lastCheck.expires = Date.now() - 1
  assert.equal((await plugin.latestRelease()).n, 3)
  plugin.checkRelease = async () => { throw new Error('offline') }
  await assert.rejects(plugin.latestRelease(null, true), /offline/)
  assert.equal(plugin.lastCheck, null)
  assert.equal(plugin.checking, null)
})

test('manual check uses the published manifest without credentials and does not downgrade a pilot', async () => {
  const f = releaseFixture()
  f.release('0.10.4')
  const offer = await f.plugin.checkRelease({ AbortController, setTimeout, clearTimeout, fetch: async (url, options) => {
    const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url)))
    assert.equal(url, manifest.applications.zotero.update_url)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.referrerPolicy, 'no-referrer')
    return { ok: true, json: async () => f.updates }
  } })
  assert.equal(offer.available, false)
  assert.ok(offer.order < 0)
  await assert.rejects(f.plugin.installRelease(offer))
  assert.deepEqual(f.received, [])
  f.plugin.version = '0.10.4'
  assert.equal(f.plugin.releaseInfo(f.updates).order, 0)
  const entry = f.release('0.11.0')
  entry.applications.zotero.strict_max_version = '9.*'
  assert.equal(f.plugin.releaseInfo(f.updates).available, false)
  entry.applications.zotero.strict_min_version = '11.0'
  entry.applications.zotero.strict_max_version = '12.*'
  assert.equal(f.plugin.releaseInfo(f.updates).available, false)
  for (const patch of [{ update_hash: '' }, { update_link: 'https://unrelated.example/addon.xpi' }, { version: '11.0.0pre2' }]) {
    Object.assign(f.release('0.11.0'), patch)
    assert.throws(() => f.plugin.releaseInfo(f.updates))
  }
})

test('explicit update binds the requested release and SHA-256 to the native install', async () => {
  const f = releaseFixture()
  const entry = f.release('0.11.0')
  const offer = f.plugin.releaseInfo(f.updates)
  assert.equal(offer.available, true)
  assert.deepEqual(f.received, [])
  await f.plugin.installRelease(offer)
  assert.deepEqual(f.received, [{ url: entry.update_link, hash: entry.update_hash }])
  assert.equal(f.installed.version, '0.11.0')
  await assert.rejects(f.plugin.installRelease(offer))
  assert.equal(f.received.length, 1)
})

test('unexpected download identity, version or compatibility cancels before installation', async () => {
  for (const patch of [{ id: 'other' }, { version: '0.10.4' }, { isCompatible: false }]) {
    const f = releaseFixture()
    f.release('0.11.0')
    Object.assign(f.clients.download, patch)
    await assert.rejects(f.plugin.installRelease(f.plugin.releaseInfo(f.updates)))
    assert.equal(f.clients.cancelled, true)
    assert.equal(f.installed.version, '0.10.5pre5')
  }
})

test('when startup precedes the first main window, initialize the reader once on window load', async () => {
  const f = releaseFixture()
  const host = f.ctx.Zotero
  host.getMainWindow = () => null
  host.getMainWindows = () => []
  f.plugin.migrateLegacyConfig = () => {}
  const calls = []
  f.ctx.startReader = async (root, win) => calls.push([root, win])
  f.plugin.addToWindow = () => {}
  await f.ctx.startup({ rootURI: 'resource://test/', version: '0.10.5pre5' })
  assert.equal(calls.length, 0)
  const first = {}
  await f.ctx.onMainWindowLoad({ window: first })
  await f.ctx.onMainWindowLoad({ window: {} })
  assert.deepEqual(calls, [['resource://test/', first]])
})

test('update offered to 7–11 keeps the same ID, with earlier and later hosts excluded', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url)))
  const host = manifest.applications.zotero
  const f = releaseFixture('0.10.5')
  const offer = f.release(manifest.version)
  offer.applications.zotero = host
  assert.equal(host.id, f.installed.id)
  for (const major of [6, 7, 8, 9, 10, 11, 12]) {
    f.ctx.Zotero.version = major + '.0.1'
    assert.equal(f.plugin.releaseInfo(f.updates).available, major >= 7 && major <= 11)
  }
})

test('preference defaults run without a document and the pane mounts only once', () => {
  const script = fs.readFileSync(new URL('./prefs.js', import.meta.url), 'utf8')
  vm.runInNewContext(script, {})
  let rendered = 0
  const root = { dataset: {} }
  const context = vm.createContext({ document: { getElementById: () => root },
    Zotero: { LitFinchPrefs: { render: node => { assert.equal(node, root); rendered++ } } } })
  vm.runInContext(script, context)
  vm.runInContext(script, context)
  assert.equal(rendered, 1)
})

test('reader waits for login identity before it can access local records, including at shutdown', async () => {
  for (const stop of [false, true]) {
    const { ctx, plugin } = releaseFixture()
    let finish
    const files = [], alerts = []
    Object.assign(ctx, { Components: {}, IOUtils: {}, PathUtils: {} })
    Object.assign(ctx.Zotero, { getMainWindows: () => [] })
    ctx.Services.prompt = { alert: (...args) => alerts.push(args) }
    const load = (url, scope) => {
      files.push(url)
      scope.PaperMindAccount = { load: () => new Promise((resolve, reject) => {
        finish = () => stop ? resolve() : reject(new Error('locked'))
      }), dispose() {} }
    }
    ctx.Services.scriptloader = stop ? { loadSubScript: load } : {
      loadSubScriptWithOptions(url, options) {
        assert.equal(options.allowUnsafeURL, true)
        load(url, options.target)
      },
    }
    const starting = ctx.startReader('resource://test/', { URL })
    assert.deepEqual(files, ['resource://test/account.js'])
    if (stop) ctx.shutdown()
    finish()
    await starting
    assert.deepEqual(files, ['resource://test/account.js'])
    assert.ok(!plugin.sidebar)
    assert.equal(alerts.length, stop ? 0 : 1)
  }
})

test('a new activation in the same bootstrap scope supersedes a pending startup', async () => {
  const { ctx, plugin } = releaseFixture()
  const win = {}, started = []
  plugin.migrateLegacyConfig = () => {}
  ctx.Zotero.getMainWindow = () => win
  ctx.Zotero.getMainWindows = () => []
  ctx.startReader = async root => started.push(root)
  let ready
  ctx.Zotero.initializationPromise = new Promise(resolve => { ready = resolve })
  const old = ctx.startup({ rootURI: 'stale/', version: '0.10.6' })
  ctx.shutdown()
  const active = ctx.startup({ rootURI: 'current/', version: '0.10.6' })
  ready()
  await Promise.all([old, active])
  assert.deepEqual(started, ['current/'])
})
