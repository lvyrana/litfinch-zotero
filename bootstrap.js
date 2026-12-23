/**
 * PaperMind Connector — Zotero 插件
 * Copyright (C) 2026 lvyrana
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 单篇文献右键菜单。题名和摘要翻译仅使用研雀的个人翻译模型。
 * 自建服务入口仍由单独的首选项控制。
 */

/* global Zotero, Services, Components */

var PaperMind = {
  repository: 'https://github.com/lvyrana/litfinch-zotero',
  pluginID: 'papermind-connector@papermind.local',

  // The release workflow publishes one stable XPI. Never use the feed as an
  // arbitrary install URL, or treat a newer local build as an available update.
  releaseInfo(data) {
    const entries = data?.addons?.[this.pluginID]?.updates
    const entry = Array.isArray(entries) && entries.length === 1 && entries[0]
    const version = entry?.version, app = entry?.applications?.zotero
    if (!this.version || typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)
        || entry.update_link !== this.repository + '/releases/download/v' + version + '/papermind-connector.xpi'
        || typeof entry.update_hash !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(entry.update_hash)
        || !/^\d+(?:\.\d+)*$/.test(app?.strict_min_version)
        || !/^\d+(?:\.\d+)*(?:\.\*)?$/.test(app?.strict_max_version)) throw new Error('更新清单无效')
    const compatible = Services.vc.compare(Zotero.version, app.strict_min_version) >= 0
      && Services.vc.compare(Zotero.version, app.strict_max_version) <= 0
    const order = Services.vc.compare(version, this.version)
    return { version, compatible, order, available: compatible && order > 0, data }
  },

  async checkRelease(win) {
    const controller = new win.AbortController()
    const timeout = win.setTimeout(() => controller.abort(), 15000)
    try {
      const response = await win.fetch(this.repository + '/releases/latest/download/updates.json', {
        signal: controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      })
      if (!response.ok) throw new Error('无法获取更新清单')
      return this.releaseInfo(await response.json())
    } finally { win.clearTimeout(timeout) }
  },

  addonManager() {
    try { return ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs').AddonManager }
    catch { return ChromeUtils.import('resource://gre/modules/AddonManager.jsm').AddonManager }
  },

  // Use Zotero's own background updater. Never change the policy of other add-ons.
  async autoUpdates(enabled) {
    const manager = this.addonManager()
    const addon = await manager.getAddonByID(this.pluginID)
    if (!addon || addon.version !== this.version) throw new Error('无法读取插件更新设置')
    if (!manager.updateEnabled || !(addon.permissions & manager.PERM_CAN_UPGRADE)) {
      return { enabled: false, locked: true }
    }
    if (typeof enabled === 'boolean') {
      addon.applyBackgroundUpdates = enabled ? manager.AUTOUPDATE_ENABLE : manager.AUTOUPDATE_DISABLE
    }
    return { enabled: manager.shouldAutoUpdate(addon), locked: false }
  },

  // Render cycles and multiple settings windows share one in-flight check.
  async latestRelease(win, manual = false) {
    if (!manual && this.lastCheck?.expires > Date.now()) return this.lastCheck.release
    if (!this.checking) {
      this.checking = this.checkRelease(win).then(release => {
        this.lastCheck = { release, expires: Date.now() + 6 * 3600000 }
        return release
      }).catch(error => {
        this.lastCheck = null
        throw error
      }).finally(() => { this.checking = null })
    }
    return this.checking
  },

  async installRelease(offer) {
    const { available, version, data } = this.releaseInfo(offer.data)
    if (!available || version !== offer.version || this.installing) throw new Error('请重新检查更新')
    const AddonManager = this.addonManager()
    this.installing = true
    try {
      const current = await AddonManager.getAddonByID(this.pluginID)
      if (current?.version !== this.version) throw new Error('本机版本已更改')
      const entry = data.addons[this.pluginID].updates[0]
      const install = await AddonManager.getInstallForURL(entry.update_link, { hash: entry.update_hash })
      // Gecko verifies the digest. Reject an unexpected identity before applying it.
      const valid = pkg => pkg?.id === this.pluginID && pkg.version === version && pkg.isCompatible !== false
      install.addListener({
        onDownloadEnded(item) {
          if (valid(item.addon)) return true
          item.cancel()
          return false
        },
      })
      await install.install()
      if (!valid(await AddonManager.getAddonByID(this.pluginID))) throw new Error('未确认安装结果')
    } finally { this.installing = false }
  },

  MENU_ID: 'papermind-open-menuitem',
  WEB_MENU_ID: 'papermind-web-menuitem',
  // The public site is archive-only, so this entry stays hidden unless turned on.
  PREF_WEB_ENTRY: 'extensions.papermind.showWebEntry',
  TOOLS_ID: 'papermind-settings-menuitem',
  PREF_BASE: 'extensions.papermind.baseURL',
  PREF_UID: 'extensions.papermind.uid',
  LEGACY_PREF_USERNAME: 'extensions.papermind.username',
  LEGACY_PREF_PASSWORD: 'extensions.papermind.password',
  PREF_CONFIG_VERSION: 'extensions.papermind.configVersion',
  PREF_LOCAL_ONLY: 'extensions.papermind.localOnly',
  CONFIG_VERSION: 3,
  DEFAULT_BASE: '',

  log(msg) {
    Zotero.debug('[papermind] ' + msg)
  },

  // Zotero 11 keeps a throwing findLogins stub. Match the complete base URL
  // (including any API path) and the existing realm on every host version.
  async findCredentials(base, realm) {
    if (!base || !realm) return []
    const manager = Services.logins
    if (manager.searchLoginsAsync) return manager.searchLoginsAsync({ origin: base, httpRealm: realm })
    return manager.findLogins(base, null, realm)
  },

  async saveCredential(base, realm, user, password) {
    if (!base || !realm) throw new Error('服务地址无效，请重新设置连接。')
    const LoginInfo = new Components.Constructor('@mozilla.org/login-manager/loginInfo;1', Components.interfaces.nsILoginInfo, 'init')
    const entry = new LoginInfo(base, null, realm, user, password, '', '')
    const [old] = await this.findCredentials(base, realm)
    const manager = Services.logins
    if (!old) return manager.addLoginAsync(entry)
    if (manager.modifyLoginAsync) return manager.modifyLoginAsync(old, entry)
    return manager.modifyLogin(old, entry)
  },

  async removeCredential(entry) {
    const manager = Services.logins
    if (manager.removeLoginAsync) return manager.removeLoginAsync(entry)
    return manager.removeLogin(entry)
  },

  getBaseURL() {
    let v = ''
    try { v = Zotero.Prefs.get(this.PREF_BASE, true) } catch (e) { /* unset */ }
    return (v || this.DEFAULT_BASE).replace(/\/+$/, '')
  },

  validateServiceBase(base, URLConstructor = URL) {
    let url
    try { url = new URLConstructor(base) } catch { throw new Error('服务地址无效，请重新设置连接。') }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && local))
      || url.username || url.password || (url.pathname && url.pathname !== '/') || url.search || url.hash) {
      throw new Error('远程服务必须使用 HTTPS；HTTP 仅用于 localhost、127.0.0.1 或 [::1] 本机调试。')
    }
    return url.origin
  },

  getUid() {
    const account = this.account?.record()?.account
    if (account) return account.data_uid
    let v = ''
    try { v = Zotero.Prefs.get(this.PREF_UID, true) } catch (e) { /* unset */ }
    return v || ''
  },

  getConfigVersion() {
    let v = 0
    try { v = Number(Zotero.Prefs.get(this.PREF_CONFIG_VERSION, true)) } catch (e) { /* unset */ }
    return v || 0
  },

  isValidUid(uid) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uid || '')
  },

  isLocalBase(base) {
    return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(base || '')
  },

  isConfigured() {
    if (this.account?.record()) return true
    if (Zotero.Prefs.get(this.PREF_LOCAL_ONLY, true)) return false
    return this.getConfigVersion() >= this.CONFIG_VERSION
      && this.isValidUid(this.getUid())
  },

  async ensureConnection(win) {
    if (this.isConfigured()) return true
    if (this.account) {
      const session = this.sidebar?.sessionFor(this.sidebar.activeItem(win))
      if (session && this.sidebar.workspace) this.sidebar.workspace.state(session).mode = 'settings'
      await this.account.start(win)
      return false
    }
    return this.promptSettings(win)
  },

  migrateLegacyConfig() {
    const uid = this.getUid()
    if (!this.isValidUid(uid) || this.getConfigVersion() >= this.CONFIG_VERSION || Zotero.Prefs.get(this.PREF_LOCAL_ONLY, true)) return false

    // v0.2.x stored the shared preview credentials in Zotero prefs. The site no
    // longer uses Basic Auth, so clear the stale secret without asking users to reconnect.
    Zotero.Prefs.set(this.LEGACY_PREF_USERNAME, '', true)
    Zotero.Prefs.set(this.LEGACY_PREF_PASSWORD, '', true)
    Zotero.Prefs.set(this.PREF_CONFIG_VERSION, this.CONFIG_VERSION, true)
    return true
  },

  connectionSnapshot() {
    const base = this.getBaseURL()
    this.validateServiceBase(base)
    return Object.freeze({ base, uid: this.getUid(), token: this.account?.record(base)?.token || '' })
  },

  requireCurrentConnection(connection) {
    let current
    try { current = this.connectionSnapshot() } catch { /* Invalid new settings also cancel the old import. */ }
    if (!current || current.base !== connection.base || current.uid !== connection.uid || current.token !== connection.token) {
      const error = new Error('连接或账号已改变，本次导入已停止。请在当前连接重新导入。')
      error.code = 'CONNECTION_CHANGED'
      throw error
    }
  },

  requestHeaders(extra = {}, connection = this.connectionSnapshot()) {
    this.validateServiceBase(connection.base)
    return {
      'X-User-ID': connection.uid,
      ...extra,
      ...(connection.token ? { Authorization: 'Bearer ' + connection.token } : {}),
    }
  },

  buildReadingUrl(base, paperId, uid) {
    this.validateServiceBase(base)
    if (this.account?.record(base)) return `${base}/paper/${encodeURIComponent(paperId)}?library=1`
    return `${base}/paper/${encodeURIComponent(paperId)}?library=1&uid=${encodeURIComponent(uid)}`
  },

  async readError(resp) {
    try {
      const text = (await resp.text()).slice(0, 500)
      if (!text) return ''
      try {
        const data = JSON.parse(text)
        return data.detail || data.error || ''
      } catch (e) {
        return text.slice(0, 160)
      }
    } catch (e) { return '' }
  },

  async requireOk(resp, action) {
    if (resp.ok) return resp

    const detail = await this.readError(resp)
    const err = new Error(`${action}失败（HTTP ${resp.status}${detail ? '：' + detail : ''}）`)
    err.status = resp.status
    throw err
  },

  connectionMessage(error, base) {
    if (error && error.status === 401) {
      return this.account ? '请打开阅读台「账号」，使用 Zotero 账号登录或重新登录。未关联账号的旧服务可在设置中粘贴专属链接。'
        : '连接未通过设备身份校验。请打开 Zotero「工具 → 研雀连接设置…」，重新粘贴专属链接。'
    }
    if (error && error.status === 403) {
      return '当前设备没有这项操作权限。请重新粘贴研雀设置页里的“我的专属链接”。'
    }
    // The site answered with its own reason (e.g. 410 archive mode); a network hint would mislead.
    if (error && error.status) return ''
    if (this.isLocalBase(base)) {
      return '插件仍在连接本机开发地址。请打开 Zotero「工具 → 研雀连接设置…」，改为线上专属链接。'
    }
    return `无法连接 ${base}。请检查网络后再试，或在 Zotero「工具 → 研雀连接设置…」重新连接。`
  },

  parsePersonalLink(win, rawLink) {
    let url
    try {
      url = new win.URL(rawLink.trim())
    } catch (e) {
      throw new Error('链接格式不正确。请直接粘贴研雀设置页复制的完整专属链接。')
    }
    this.validateServiceBase(url.origin, win.URL)
    if (url.username || url.password) throw new Error('专属链接不得包含用户名或密码。')
    const uid = (url.searchParams.get('uid') || '').trim().toLowerCase()
    if (!this.isValidUid(uid)) {
      throw new Error('链接里没有有效的设备 ID。请在研雀「设置」页点击“复制我的专属链接”后再粘贴。')
    }
    return { base: url.origin, uid }
  },

  async promptSettings(win) {
    const ps = Services.prompt
    if (this.account?.record() || this.account?.pending || this.account?.starting) {
      ps.alert(win, '研雀', '请先在阅读台账号设置中退出或取消登录，再更改旧版连接。')
      return false
    }

    const currentUid = this.getUid()
    const currentBase = this.getBaseURL()
    const link = {
      value: this.isValidUid(currentUid) && currentBase
        ? `${currentBase}/?uid=${currentUid}`
        : this.DEFAULT_BASE,
    }
    if (!ps.prompt(win, '研雀连接设置',
      '打开研雀 → 设置 → 点击“复制我的专属链接”，然后粘贴到这里：', link, null, {})) {
      return false
    }

    let parsed
    try {
      parsed = this.parsePersonalLink(win, link.value)
    } catch (e) {
      ps.alert(win, '研雀', e.message)
      return false
    }

    await this.account?.load?.(parsed.base)
    Zotero.Prefs.set(this.PREF_BASE, parsed.base, true)
    Zotero.Prefs.set(this.PREF_UID, parsed.uid, true)
    Zotero.Prefs.set(this.LEGACY_PREF_USERNAME, '', true)
    Zotero.Prefs.set(this.LEGACY_PREF_PASSWORD, '', true)
    Zotero.Prefs.set(this.PREF_CONFIG_VERSION, this.CONFIG_VERSION, true)

    try {
      const resp = await win.fetch(parsed.base + '/api/settings', {
        headers: this.requestHeaders(),
        redirect: 'error', credentials: 'omit',
      })
      await this.requireOk(resp, '连接测试')
      Zotero.Prefs.set(this.PREF_LOCAL_ONLY, false, true)
      ps.alert(win, '研雀', '连接成功。现在可以右键文献 →「用研雀精读」。')
    } catch (e) {
      this.log('connection test failed: ' + e)
      ps.alert(win, '研雀',
        this.connectionMessage(e, parsed.base) + '\n\n技术信息：' + e.message)
      return false
    }
    return true
  },

  /** 从 extra 字段提取 PMID */
  extractPmid(extra) {
    const m = /PMID:\s*(\d+)/i.exec(extra || '')
    return m ? m[1] : ''
  },

  buildPaper(item) {
    const authors = item.getCreators()
      .map(c => [c.firstName, c.lastName].filter(Boolean).join(' '))
      .filter(Boolean)
      .join(', ')
    const doi = item.getField('DOI') || ''
    return {
      title: item.getField('title') || '(untitled)',
      abstract: item.getField('abstractNote') || '',
      authors,
      journal: item.getField('publicationTitle') || item.getField('conferenceName') || '',
      pub_date: item.getField('date') || '',
      doi,
      pmid: this.extractPmid(item.getField('extra')),
      link: item.getField('url') || (doi ? 'https://doi.org/' + doi : ''),
      source: 'zotero',
    }
  },

  async uploadPdf(win, paperId, bytes, connection) {
    const file = new win.Blob([bytes], { type: 'application/pdf' })
    if (file.size < 5 || file.size > 50 * 1024 * 1024) throw new Error('PDF 文件应为 5 字节至 50MB。')
    const request = async (path, options = {}) => {
      this.requireCurrentConnection(connection)
      const response = await win.fetch(connection.base + path, {
        ...options, headers: this.requestHeaders(options.headers || {}, connection),
        credentials: 'omit', redirect: 'error',
      })
      this.requireCurrentConnection(connection)
      return response
    }
    const config = await request('/api/file-storage')
    let mode = 'server'
    if (config.status !== 404) {
      await this.requireOk(config, '查询文件上传方式')
      mode = (await config.json()).mode
    }
    if (mode === 'server') {
      const form = new win.FormData()
      form.append('file', file, 'paper.pdf')
      return this.requireOk(await request(`/api/library/${paperId}/pdf`, { method: 'POST', body: form }), '上传 PDF')
    }
    if (mode !== 'direct') throw new Error('文件上传服务尚未准备好。')
    if (!connection.token) throw new Error('云端 PDF 上传需要在阅读台登录研雀账号。')
    const response = await request('/api/file-grant', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: paperId, size: file.size }),
    })
    await this.requireOk(response, '获取 PDF 上传许可')
    const grant = await response.json()
    const url = new win.URL(grant.upload_url)
    if (url.origin !== 'https://vercel.com' || url.pathname !== '/api/blob/' || url.username || url.password
      || !/^[0-9a-f]{32}$/.test(grant.upload_id)) throw new Error('文件上传许可无效。')
    this.requireCurrentConnection(connection)
    // Signed URLs are short-lived capabilities. Do not send account headers,
    // browser cookies or referrers to Blob, and never log a signed URL/error.
    let uploaded
    try {
      uploaded = await win.fetch(url.href, { method: 'PUT', body: file,
        headers: { 'Content-Type': 'application/pdf' }, credentials: 'omit',
        redirect: 'error', referrerPolicy: 'no-referrer' })
    } catch {
      throw new Error('PDF 直传连接失败，请重试。')
    }
    this.requireCurrentConnection(connection)
    if (!uploaded.ok) throw new Error(`PDF 直传失败（HTTP ${uploaded.status}），请重试。`)
    return this.requireOk(await request(`/api/library/${paperId}/pdf-upload/${grant.upload_id}`, {
      method: 'POST',
    }), '确认 PDF 保存')
  },

  // 「精读」在 Zotero 内阅读；「导入到自建服务」走原来的保存、上传、打开网页流程。
  async openSelected(win, { web = false } = {}) {
    if (!web) {
      this.sidebar?.focusPane(win)
      return
    }
    let item = win.ZoteroPane?.getSelectedItems()?.[0]
    if (!item) {
      Services.prompt.alert(win, '研雀', '请先选中一条文献。')
      return
    }
    if (item.isAttachment() && item.parentItemID) {
      item = Zotero.Items.get(item.parentItemID)
    }
    if (!item.isRegularItem()) {
      Services.prompt.alert(win, '研雀', '请选中一条文献条目（而不是笔记或独立附件）。')
      return
    }

    if (!this.getBaseURL()) {
      Services.prompt.alert(win, '研雀', '尚未配置自建服务地址。如需连接自建研雀服务，请先在设置中配置连接。')
      return
    }
    if (!await this.ensureConnection(win)) {
      // The account section is hidden in the panel, so say what the browser tab is for.
      if (this.account) {
        Services.prompt.alert(win, '研雀', this.account.pending
          ? `网页端需要先登录研雀账号。已在浏览器打开登录页，连接码：${this.account.pending.code}。\n确认后回到 Zotero，再点一次「导入到自建服务」。`
          : '网页端登录未能开始：' + this.account.status)
      }
      return
    }
    const base = this.getBaseURL()

    try {
      const connection = this.connectionSnapshot()
      const paper = this.buildPaper(item)
      const includePdf = { value: false }
      if (!Services.prompt.confirmCheck(win, '导入到自建服务',
        `将题名、作者、摘要等文献信息发送到 ${connection.base} 并打开网页？\n\n${paper.title}`,
        '同时上传 PDF（如有，目标为自建服务或其配置的 Vercel Blob）', includePdf)) return
      this.requireCurrentConnection(connection)
      // 1. 保存元数据到 PaperMind 收藏库
      const saveResp = await win.fetch(base + '/api/library/save', {
        method: 'POST',
        headers: this.requestHeaders({ 'Content-Type': 'application/json' }, connection),
        redirect: 'error', credentials: 'omit',
        body: JSON.stringify({ paper, chats: [] }),
      })
      await this.requireOk(saveResp, '保存文献')
      const saved = await saveResp.json()
      this.requireCurrentConnection(connection)
      if (!saved.id) throw new Error('save 未返回 id')
      this.log('saved rowid=' + saved.id)

      // 2. 上传最佳 PDF 附件（没有就跳过，PaperMind 侧还能自动找 OA 全文）
      try {
        const att = includePdf.value ? await item.getBestAttachment() : null
        if (att && att.attachmentContentType === 'application/pdf') {
          const path = await att.getFilePathAsync()
          if (path) {
            const bytes = await win.IOUtils.read(path)
            const upResp = await this.uploadPdf(win, saved.id, bytes, connection)
            this.log('pdf upload HTTP ' + upResp.status)
          }
        }
      } catch (e) {
        if (e.code === 'CONNECTION_CHANGED') throw e
        this.log('pdf upload skipped: ' + e)
        Services.prompt.alert(win, '研雀', '文献信息已保存，PDF 未上传。\n' + e.message + '\n可在即将打开的网页补传 PDF。')
      }

      // 3. 打开浏览器进入阅读页（?uid= 让新浏览器自动继承设备身份）
      this.requireCurrentConnection(connection)
      Zotero.launchURL(this.buildReadingUrl(base, saved.id, connection.uid))
    } catch (e) {
      this.log('openSelected failed: ' + e)
      Services.prompt.alert(win, '研雀',
        ['发送失败：' + e.message, this.connectionMessage(e, base)].filter(Boolean).join('\n\n'))
    }
  },

  itemFields: [
    { field: 'title', name: '标题', key: 'titleTranslation' },
    { field: 'abstractNote', name: '摘要', key: 'abstractTranslation' },
  ],

  selectedPaper(win) {
    const items = win.ZoteroPane?.getSelectedItems() || []
    if (items.length !== 1) return null
    const item = items[0]
    const paper = item.isAttachment?.() && item.parentItemID ? Zotero.Items.get(item.parentItemID) : item
    return paper?.isRegularItem?.() && !paper.deleted && !item.deleted ? paper : null
  },

  // Translate and Style Pro read one "key: value" per line of Zotero Extra.
  itemTranslation(item, key) {
    const line = new RegExp('^' + key + '\\s*:', 'i')
    for (const part of String(item.getField('extra') || '').split(/\r?\n/)) {
      if (!line.test(part)) continue
      const text = part.replace(line, '').trim()
      if (text) return text
    }
    return ''
  },

  async translateItem(win, { field, name, key }) {
    const alert = message => Services.prompt.alert(win, '研雀 · ' + name + '译文', message)
    const item = this.selectedPaper(win)
    if (!item) return alert('请选中一篇文献。')
    const existing = this.itemTranslation(item, key)
    if (existing) return alert(existing)
    if (this.itemTask) return alert('正在翻译，请稍后再试。')
    const source = () => String(item.getField(field) || '').trim()
    const original = source()
    if (!original) return alert('这篇文献没有' + name + '。')
    if (this.sidebar?.workspace?.mostlyChinese(original)) return alert(name + '已是中文。')
    const editable = () => !item.deleted && item.isEditable() && Zotero.Libraries.get(item.libraryID)?.editable
    if (!editable()) return alert('条目只读，无法保存译文。')
    if (item.libraryID !== Zotero.Libraries.userLibraryID &&
        !Services.prompt.confirm(win, '研雀', '将' + name + '发送给已配置的翻译模型，并把译文保存至群组文库？')) return

    const controller = new win.AbortController()
    this.itemTask = { win, controller }
    const timer = win.setTimeout(() => controller.abort(), 90000)
    let failure
    try {
      const result = await this.ai.request(win, '/api/translate', { itemField: field, text: original }, controller.signal)
      if (controller.signal.aborted || win.closed) throw new Error('翻译已取消。')
      // Keep model output inside one field, including for structured abstracts.
      const text = typeof result.translated === 'string'
        ? result.translated.replace(/[\s\u0000-\u001f]+/g, ' ').trim() : ''
      if (!result.ok || !text) throw new Error('未收到有效译文。')
      if (this.selectedPaper(win) !== item || !editable() || source() !== original) {
        throw new Error('条目或原文已变化，未保存译文。')
      }
      if (this.itemTranslation(item, key)) throw new Error('已有新译文，已保留。')
      const extra = String(item.getField('extra') || '')
      const empty = new RegExp('^' + key + '[ \\t]*:[ \\t]*$', 'im')
      const entry = key + ': ' + text
      const updated = empty.test(extra) ? extra.replace(empty, () => entry)
        : extra + (extra && !extra.endsWith('\n') ? '\n' : '') + entry
      try {
        item.setField('extra', updated)
        await item.saveTx()
      } catch {
        if (item.getField('extra') === updated) item.setField('extra', extra)
        throw new Error('译文未能保存，请检查条目的编辑权限。')
      }
    } catch (error) {
      failure = controller.signal.aborted ? '翻译超时，请重试。' : error.message
    } finally {
      win.clearTimeout(timer)
      if (this.itemTask?.controller === controller) this.itemTask = null
      else failure = null
    }
    if (failure && !win.closed) alert(failure)
  },

  addToWindow(win) {
    this.sidebar?.addToWindow(win)
    const doc = win.document
    if (doc.getElementById(this.MENU_ID)) return

    // 文献右键菜单
    const itemMenu = doc.getElementById('zotero-itemmenu')
    if (itemMenu) {
      const menu = doc.createXULElement('menu')
      menu.id = this.MENU_ID
      menu.setAttribute('label', '研雀')
      const popup = doc.createXULElement('menupopup')
      const add = (label, action) => {
        const command = doc.createXULElement('menuitem')
        command.setAttribute('label', label)
        command.addEventListener('command', action)
        popup.appendChild(command)
        return command
      }
      const entries = this.itemFields.map(spec => add('翻译' + spec.name, () => this.translateItem(win, spec)))
      add('精读', () => this.openSelected(win))
      if (Zotero.Prefs.get(this.PREF_WEB_ENTRY, true) === true) {
        add('导入到自建服务', () => this.openSelected(win, { web: true })).id = this.WEB_MENU_ID
      }
      menu.appendChild(popup)
      menu.refreshLitFinch = event => {
        if (event.target !== itemMenu) return
        const paper = this.selectedPaper(win)
        menu.hidden = !paper
        if (!paper) return
        this.itemFields.forEach(({ field, name, key }, i) => {
          const value = this.itemTranslation(paper, key)
          entries[i].setAttribute('label', value ? '查看' + name + '译文' : '翻译' + name)
          entries[i].disabled = !value && !String(paper.getField(field) || '').trim()
        })
      }
      itemMenu.addEventListener('popupshowing', menu.refreshLitFinch)
      itemMenu.appendChild(menu)
    }

    // Tools 菜单：连接设置
    const toolsMenu = doc.getElementById('menu_ToolsPopup')
    if (toolsMenu && !doc.getElementById(this.TOOLS_ID)) {
      const mi = doc.createXULElement('menuitem')
      mi.id = this.TOOLS_ID
      mi.setAttribute('label', '研雀连接设置…')
      mi.addEventListener('command', () => {
        this.sidebar?.focusPane(win)
        const session = this.sidebar?.sessionFor(this.sidebar.activeItem(win))
        if (session && this.sidebar.workspace) { this.sidebar.workspace.state(session).mode = 'settings'; this.sidebar.refresh(session) }
      })
      toolsMenu.appendChild(mi)
    }
  },

  removeFromWindow(win) {
    if (this.itemTask?.win === win) {
      this.itemTask.controller.abort()
      this.itemTask = null
    }
    this.sidebar?.removeFromWindow(win)
    const doc = win.document
    const menu = doc.getElementById(this.MENU_ID)
    if (menu) menu.parentNode?.removeEventListener('popupshowing', menu.refreshLitFinch)
    for (const id of [this.MENU_ID, this.TOOLS_ID]) {
      const el = doc.getElementById(id)
      if (el) el.remove()
    }
  },
}

// ── bootstrap entry points ──────────────────────────────────

function install() {}

async function startup({ rootURI, version }) {
  // Disabling and re-enabling can reuse the same bootstrap scope. Only the
  // current activation may finish async initialization or register controls.
  const activation = PaperMind.activation = {}
  await Zotero.initializationPromise
  if (activation !== PaperMind.activation) return
  PaperMind.version = version
  PaperMind.migrateLegacyConfig()
  const win = Zotero.getMainWindow()
  // On a cold launch the chrome window can arrive after plugin startup.
  if (!win) { PaperMind.pendingRoot = rootURI; return }
  await startReader(rootURI, win)
}

async function startReader(rootURI, win) {
  const activation = PaperMind.activation
  try {
    const scope = { Zotero, Services, PaperMind, Components, ChromeUtils, URL: win.URL }
    // Privileged Firefox globals are used only for local reading records.
    if (typeof IOUtils === 'undefined') Components.utils.importGlobalProperties(['IOUtils', 'PathUtils'])
    scope.IOUtils = IOUtils
    scope.PathUtils = PathUtils
    const load = file => {
      const loader = Services.scriptloader
      if (loader.loadSubScriptWithOptions) {
        loader.loadSubScriptWithOptions(rootURI + file, { target: scope, allowUnsafeURL: true })
      } else loader.loadSubScript(rootURI + file, scope)
    }
    load('account.js')
    // Resolve the data owner before a sidebar or the local search can read files.
    PaperMind.account = scope.PaperMindAccount
    try { await PaperMind.account.load() }
    catch {
      if (activation === PaperMind.activation) Services.prompt.alert(win, '研雀',
        '无法读取原有登录记录，阅读台暂未打开。本地记录已保留，请检查 Zotero 密码管理器后重新启用研雀。')
      return
    }
    if (activation !== PaperMind.activation) return
    load('ai.js')
    PaperMind.ai = scope.PaperMindAI
    if (!PaperMind.isValidUid(Zotero.Prefs.get(PaperMind.PREF_UID, true))) {
      Zotero.Prefs.set(PaperMind.PREF_UID, win.crypto.randomUUID(), true)
      // New local-only identity must not be mistaken for an old configured service on restart.
      Zotero.Prefs.set(PaperMind.PREF_CONFIG_VERSION, PaperMind.CONFIG_VERSION, true)
      Zotero.Prefs.set(PaperMind.PREF_LOCAL_ONLY, true, true)
    }
    load('sidebar.js')
    load('reader-context.js')
    load('workspace.js')
    PaperMind.sidebar = scope.PaperMindSidebar
    scope.PaperMindWorkspace.install(PaperMind.sidebar)
    PaperMind.sidebar.workspace = scope.PaperMindWorkspace
    PaperMind.sidebar.init(rootURI)
    try {
      load('memory.js')
      PaperMind.memory = scope.PaperMindMemory
      PaperMind.memory.workspace = scope.PaperMindWorkspace
      await PaperMind.memory.start()
    } catch (error) { PaperMind.log('local reading search setup failed: ' + error.message) }
    if (activation !== PaperMind.activation) return
    // List the plugin in Zotero's Settings window next to other plugins.
    Zotero.LitFinchPrefs = { render: root => scope.PaperMindWorkspace.renderPreferences(root) }
    try {
      const id = await Zotero.PreferencePanes?.register({ pluginID: PaperMind.pluginID,
        src: rootURI + 'prefs.xhtml', scripts: [rootURI + 'prefs.js'], label: '研雀', image: rootURI + 'icon.svg' })
      if (activation === PaperMind.activation) PaperMind.prefPaneID = id
      else if (id) Zotero.PreferencePanes.unregister(id)
    } catch (error) { PaperMind.log('settings pane registration failed: ' + error) }
  } catch (error) {
    // A sidebar registration failure must not remove the existing web entry.
    PaperMind.log('sidebar initialization failed: ' + error)
  }
  if (activation !== PaperMind.activation) return
  for (const win of Zotero.getMainWindows()) {
    PaperMind.addToWindow(win)
  }
}

async function onMainWindowLoad({ window }) {
  if (PaperMind.pendingRoot) {
    const rootURI = PaperMind.pendingRoot
    delete PaperMind.pendingRoot
    await startReader(rootURI, window)
    if (Zotero.getMainWindows().includes(window)) return
  }
  if (PaperMind.sidebar) PaperMind.addToWindow(window)
}

function onMainWindowUnload({ window }) {
  PaperMind.removeFromWindow(window)
}

function shutdown() {
  PaperMind.activation = null
  delete PaperMind.pendingRoot
  const closing = PaperMind.memory?.shutdown().catch(() => PaperMind.log('local connection file cleanup failed'))
  PaperMind.account?.dispose()
  PaperMind.sidebar?.destroy()
  if (typeof Zotero !== 'undefined') {
    if (PaperMind.prefPaneID) Zotero.PreferencePanes?.unregister?.(PaperMind.prefPaneID)
    delete Zotero.LitFinchPrefs
    for (const win of Zotero.getMainWindows()) {
      PaperMind.removeFromWindow(win)
    }
  }
  PaperMind.account = PaperMind.ai = PaperMind.memory = PaperMind.sidebar = null
  delete PaperMind.prefPaneID
  return closing
}

function uninstall() {}
