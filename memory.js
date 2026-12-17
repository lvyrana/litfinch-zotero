/* Copyright (C) 2026 lvyrana · SPDX-License-Identifier: AGPL-3.0-only */
/* global Zotero, PaperMind, IOUtils, PathUtils */
// Search saved records only. Do not load workspaces, extract PDFs or invoke a model.
var PaperMindMemory = {
  path: '/litfinch/readings',
  pref: 'extensions.papermind.agentReadScope',
  scopes: { all: '卡片、带读和问答', cards: '仅卡片', discussions: '仅带读和问答' },
  identity() {
    return [PaperMind.getBaseURL(), PaperMind.getUid(), Zotero.Libraries.userLibraryID].join('|')
  },
  sessionPath() { return PathUtils.join(Zotero.Profile.dir, 'litfinch-agent', 'session.json') },
  // Persist only an account-bound opt-in. The short-lived capability changes on every launch.
  async grant(scope) {
    return scope + ':' + await this.workspace.recordName('grant|' + this.identity() + '|' + (Zotero.Users?.getCurrentUserID?.() || ''))
  },
  async start() {
    const generation = this.generation
    const grant = Zotero.Prefs.get(this.pref, true)
    if (!grant) return
    const scope = String(grant).split(':')[0]
    if (Object.hasOwn(this.scopes, scope) && grant === await this.grant(scope)
        && generation === this.generation && grant === Zotero.Prefs.get(this.pref, true)) await this.enable(scope)
  },
  settingsViews: new Set(),
  notifySettings() {
    for (const ref of this.settingsViews) {
      try {
        const view = ref.deref()
        if (view?.isConnected) view.syncAccess()
        else this.settingsViews.delete(ref)
      } catch { this.settingsViews.delete(ref) }
    }
  },
  stop() {
    this.generation = (this.generation || 0) + 1
    this.active = null
    if (this.endpoint && Zotero.Server.Endpoints[this.path] === this.endpoint) delete Zotero.Server.Endpoints[this.path]
    this.endpoint = null
    this.notifySettings()
  },
  async disable() {
    this.stop()
    Zotero.Prefs.set(this.pref, '', true)
    await IOUtils.remove(this.sessionPath(), { ignoreAbsent: true })
  },
  async shutdown() {
    const active = this.active
    this.stop()
    if (active) await IOUtils.remove(this.sessionPath(), { ignoreAbsent: true })
  },
  async enable(scope) {
    const port = Zotero.Server?.port
    if (!Object.hasOwn(this.scopes, scope) || !Number.isInteger(port) || !port || !Zotero.Server.Endpoints) throw new Error('请先开启 Zotero 本机连接服务。')
    this.stop()
    const generation = this.generation, identity = this.identity(), grant = await this.grant(scope)
    const crypto = Zotero.getMainWindow().crypto
    const token = crypto.randomUUID() + crypto.randomUUID()
    const path = this.sessionPath()
    await IOUtils.makeDirectory(PathUtils.join(Zotero.Profile.dir, 'litfinch-agent'), { ignoreExisting: true, permissions: 0o700 })
    // Zotero 10 can create a 0644 file even with permissions in writeJSON.
    // Restrict the completed file before registering any endpoint.
    await IOUtils.writeJSON(path, { port, token }, { tmpPath: path + '.tmp', mode: 'overwrite' })
    try { await IOUtils.setPermissions(path, 0o600) }
    catch (error) {
      await IOUtils.remove(path, { ignoreAbsent: true })
      throw error
    }
    if (generation !== this.generation || identity !== this.identity()) return
    const memory = this
    const session = { scope, identity, port }
    this.endpoint = class {
      supportedMethods = ['POST']
      supportedDataTypes = ['application/json']
      async init({headers, data}) {
        const denied = [403, 'application/json', '{}']
        const valid = () => memory.active === session && memory.identity() === identity && Zotero.Prefs.get(memory.pref, true) === grant
        if (!valid() || headers.host !== '127.0.0.1:' + port || 'origin' in headers || headers.authorization !== 'Bearer ' + token) return denied
        try {
          if (grant !== await memory.grant(scope)) return denied
          const result = await memory.query(data, scope)
          if (grant !== await memory.grant(scope) || !valid()) return denied
          const body = JSON.stringify(result)
          session.lastQuery = 'ok'
          memory.notifySettings()
          return [200, 'application/json', body]
        } catch {
          if (!valid()) return denied
          session.lastQuery = 'error'
          memory.notifySettings()
          return [400, 'application/json', '{}']
        }
      }
    }
    Zotero.Prefs.set(this.pref, grant, true)
    this.active = session
    Zotero.Server.Endpoints[this.path] = this.endpoint
    this.notifySettings()
  },

  // The filename is a hash of the active account, library and item key. Match from
  // the library side so orphaned records, other identities and group libraries stay out.
  async records(identity, onlyPaper) {
    const dir = PathUtils.join(Zotero.Profile.dir, 'papermind-reading')
    if (!await IOUtils.exists(dir)) return []
    const paths = new Set(await IOUtils.getChildren(dir))
    if (!paths.size) return []
    const libraryID = Zotero.Libraries.userLibraryID
    const papers = onlyPaper ? [Zotero.Items.getByLibraryAndKey(libraryID, onlyPaper)] : await Zotero.Items.getAll(libraryID, true, false)
    const matches = []
    const match = async paper => {
      if (!paper || paper.deleted || paper.libraryID !== libraryID || !paper.isRegularItem() || !/^[A-Z0-9]{8}$/.test(paper.key)) return
      const key = identity + '|' + paper.key
      const pathFor = async k => PathUtils.join(dir, await this.workspace.recordName(k))
      let path = await pathFor(key)
      if (!paths.has(path) && key.startsWith('|')) path = await pathFor(this.workspace.legacyStoragePrefix + key)
      if (paths.has(path)) matches.push({ paper, path })
    }
    for (let i = 0; i < papers.length; i += 64) {
      await Promise.all(papers.slice(i, i + 64).map(match))
      if (matches.length === paths.size) break
    }
    return matches
  },
  source(paper, src) {
    if (!src || src.libraryID !== paper.libraryID || !/^[A-Z0-9]{8}$/.test(src.attachmentKey)) return
    const file = Zotero.Items.getByLibraryAndKey(paper.libraryID, src.attachmentKey)
    if (!file?.isAttachment?.() || file.deleted || file.parentItemID !== paper.id || file.libraryID !== paper.libraryID) return
    const page = Number.isSafeInteger(src.page) && src.page > 0 ? src.page : null
    return { page, url: 'zotero://open-pdf/library/items/' + file.key + (page ? '?page=' + page : '') }
  },
  entries(paper, data, scope) {
    if (data.version !== 1 || !Array.isArray(data.cards) || !Array.isArray(data.messages)) throw new Error('记录格式有误')
    const entries = []
    const add = (kind, origin, question, item) => {
      if (typeof item?.content !== 'string' || !item.content.trim()) return
      const source = this.source(paper, item.source)
      const text = item.content.trim()
      entries.push({ kind, origin, question: typeof question === 'string' ? question.slice(0,1800) : '', text,
        ...(source ? { source } : {}) })
    }
    if (scope !== 'discussions') {
      for (const card of data.cards) {
        const origin = ['原文','个人笔记','个人编辑','AI 解读'].includes(card?.origin) ? card.origin : '历史卡片'
        add('card', origin, card?.title, card)
      }
    }
    if (scope !== 'cards') {
      if (data.guide && !data.messages.some(m => m?.role === 'assistant' && m.content === data.guide.content)) {
        add('guide', 'AI 带读', data.guide.question || '历史带读', data.guide)
      }
      data.messages.forEach((msg, i) => {
        const prev = data.messages[i - 1]
        if (msg?.role !== 'assistant' || prev?.role !== 'user') return
        const prompt = prev.display || msg.question || String(prev.content || '').split(/\n(?:所选)?原文/)[0]
        if (msg.kind === 'read' || prev.kind === 'read') add('guide', 'AI 带读', prompt, msg)
        else add('chat', 'AI 回答', prompt, msg)
      })
    }
    return entries
  },
  async query({op, query = '', paper, offset = 0, limit = 8, kind = 'all'}, scope = 'all') {
    const reading = op === 'read'
    if (!['recent','search','read'].includes(op) || !['all','chat','card','guide'].includes(kind)
        || !Number.isSafeInteger(limit) || limit < 1 || limit > 20 || !Number.isSafeInteger(offset) || offset < 0
        || (reading && (typeof paper !== 'string' || !/^[A-Z0-9]{8}$/.test(paper)))
        || typeof query !== 'string' || query.length > 160 || (op === 'search' && !query.trim())) throw new Error('检索条件无效')
    const identity = this.identity(), results = []
    const words = op === 'search' ? query.trim().toLowerCase().split(/\s+/) : []
    let skipped = 0
    for (const match of await this.records(identity, reading ? paper : null)) {
      const {paper: item, path} = match
      try {
        const stat = await IOUtils.stat(path, {followSymlinks:false})
        if (stat.type !== 'regular' || stat.size > 32 * 1024 * 1024) { skipped++; continue }
        const entries = this.entries(item, await IOUtils.readJSON(path), scope)
        if (!entries.length || item.deleted) continue
        const info = { paper: item.key, title: item.getField('title').slice(0,500), savedAt: new Date(stat.lastModified).toISOString(),
          url: 'zotero://select/library/items/' + item.key }
        if (op === 'recent') { results.push({ ...info, count: entries.length }); continue }
        entries.forEach((entry, index) => {
          if (kind !== 'all' && kind !== entry.kind) return
          const body = entry.text.toLowerCase(), head = (info.title + ' ' + entry.question).toLowerCase()
          if (!words.every(word => head.includes(word) || body.includes(word))) return
          const at = words.map(w => body.indexOf(w)).find(n => n >= 0) || 0
          const start = reading ? 0 : Math.max(0, at - 75), end = start + (reading ? 8000 : 260)
          const text = (start ? '…' : '') + entry.text.slice(start,end) + (end < entry.text.length ? '…' : '')
          results.push({ ...info, ...entry, index, text, truncated: start > 0 || end < entry.text.length })
        })
      } catch { skipped++ }
    }
    if (identity !== this.identity()) throw new Error('阅读身份已更改，请重新检索。')
    results.sort((a,b) => b.savedAt.localeCompare(a.savedAt) || a.paper.localeCompare(b.paper))
    const items = results.slice(offset, offset + Math.min(limit, reading ? 4 : 20))
    return { items, total: results.length, skipped, next: offset + items.length < results.length ? offset + items.length : null }
  },

  renderSettings(parent, el, button) {
    const section = el('section', null, parent, 'pmw-history-access')
    const header = el('div', null, section, 'pmw-row')
    const title = '允许本地 Personal Agent 接入'
    el('h3', title, header)
    const toggle = button(header, '', async () => {
      if (this.changing || this.active !== active) { sync(); return }
      const disable = !!active
      this.changing = true
      this.notifySettings()
      let message = ''
      try {
        if (disable) await this.disable()
        else await this.enable(select.value)
      } catch { message = '未能更新查询权限，请检查 Zotero 本机连接服务与目录权限。' }
      finally {
        this.changing = false
        this.notifySettings()
        sync(message)
      }
    })
    toggle.className = 'pmw-access-switch'
    toggle.setAttribute('role', 'switch')
    toggle.setAttribute('aria-label', title)
    el('p', '通过 MCP 只读访问 Zotero 个人库中的研雀阅读记录。', section)
    const label = el('label', '访问范围', section, 'pmw-setting-row')
    const select = el('select', null, label)
    select.setAttribute('aria-label', '访问范围')
    for (const [value, name] of Object.entries(this.scopes)) el('option', name, select).value = value
    const state = el('div', null, section, 'pmw-setting-row')
    el('span', '本次会话', state)
    const result = el('span', null, state, 'pmw-session')
    result.setAttribute('role', 'status')
    el('p', 'Agent 可能将查询结果发送至云端。', section, 'pmw-muted')
    const error = el('div', null, section, 'pmw-error')
    error.setAttribute('role', 'alert')
    const help = el('details', null, section, 'pmw-source')
    el('summary', '接入说明', help)
    el('p', '需在本地 Personal Agent 中配置研雀 MCP 服务，并保持 Zotero 运行。调整访问范围前需关闭接入。', help)
    el('p', '授权范围不含 PDF 全文、草稿或 API 密钥。撤销授权后停止新查询，已发送的数据无法收回。', help)
    let active
    const sync = (message = '') => {
      active = this.active
      toggle.disabled = !!this.changing
      toggle.setAttribute('aria-checked', String(!!active))
      if (active) select.value = active.scope
      select.disabled = !!active || !!this.changing
      label.title = active ? '调整访问范围前需关闭接入' : ''
      const ready = active && active.identity === this.identity() && active.port === Zotero.Server?.port
        && Zotero.Server?.Endpoints?.[this.path] === this.endpoint
      const status = !active ? 'off' : !ready ? 'offline' : active.lastQuery || 'waiting'
      result.dataset.state = status
      result.textContent = { off: '未开启', offline: '服务不可用', waiting: '尚未收到查询',
        ok: '最近一次查询成功', error: '最近一次查询失败' }[status]
      error.textContent = message
    }
    section.syncAccess = sync
    this.notifySettings()
    this.settingsViews.add(new WeakRef(section))
    sync()
  },
  renderSearch(root, head, state, el, button) {
    const line = el('div', null, head, 'pmw-row')
    line.style.marginTop = '10px'
    const input = el('input', null, line)
    input.type = 'search'
    input.setAttribute('aria-label', '搜索个人库阅读记录')
    input.placeholder = '搜标题、卡片、带读和问答'
    input.value = state.query
    input.maxLength = 160
    input.style.cssText = 'flex:1;min-width:0;padding:7px 9px;border:1px solid var(--pm-field-line);border-radius:7px;color:inherit;background:var(--pm-bg);font:inherit'
    const submit = () => show({op:input.value.trim() ? 'search' : 'recent', query:input.value.trim()})
    button(line, '搜索', submit).className = 'pmw-primary'
    input.addEventListener('input', () => { state.query = input.value })
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); submit() }
    })
    const status = el('div', null, head, 'pmw-muted')
    status.style.marginTop = '7px'
    status.setAttribute('role','status')
    const content = el('main', null, root, 'pmw-scroll')
    let turn = 0
    const show = async args => {
      const request = ++turn
      status.textContent = '正在检索个人库…'
      content.replaceChildren()
      let result
      try { result = await this.query(args) } catch {
        if (request === turn) status.textContent = '暂时无法读取本机记录，请重新搜索。'
        return
      }
      if (!root.isConnected || request !== turn) return
      const {items, total, next, skipped} = result
      const recent = args.op === 'recent', reading = args.op === 'read'
      status.textContent = (recent ? '最近保存 · ' + total + ' 篇' : '找到 ' + total + ' 条') + ' · 仅本机个人库'
        + (skipped ? ' · 跳过 ' + skipped + ' 份无法读取的记录' : '')
      if (reading) button(content, '返回结果', submit).className = 'pmw-link'
      if (!total) el('p', recent ? '精读论文或保存卡片后，可在这里回顾。' : '没有找到记录。试试更短的词，或清空后搜索查看最近记录。', content)
      for (const item of items) {
        const card = el('article', null, content, 'pmw-card')
        const date = new Date(item.savedAt).toLocaleDateString('zh-CN')
        el('div', date + ' · ' + (recent ? item.count + ' 条记录' : item.origin), card, 'pmw-muted')
        el('strong', item.title || '未命名论文', card)
        if (item.question) {
          if (item.kind === 'chat') el('div', '当时的提问', card, 'pmw-muted')
          el('p', item.question, card)
        }
        if (item.text) {
          if (item.kind === 'chat') el('div', 'AI 回答', card, 'pmw-muted')
          el('div', item.text, card, 'pmw-text')
        }
        const links = el('div', null, card, 'pmw-actions')
        if (!reading) {
          button(links, recent ? '查看记录' : '查看上下文', () => show({op:'read',paper:item.paper,offset:item.index || 0})).className = 'pmw-link'
        }
        button(links, '定位条目', () => Zotero.launchURL(item.url)).className = 'pmw-link'
        if (item.source) button(links, item.source.page ? '原文第 ' + item.source.page + ' 页' : '原文附件',
          () => Zotero.launchURL(item.source.url)).className = 'pmw-link'
      }
      const nav = el('div', null, content, 'pmw-row')
      if (args.offset) button(nav, '上一页', () => show({...args, offset:Math.max(0,args.offset-(reading ? 4 : 8))}))
      if (next !== null) button(nav, '下一页', () => show({...args, offset:next}))
      content.scrollTop = 0
    }
    input.focus()
    void submit()
  },
}
