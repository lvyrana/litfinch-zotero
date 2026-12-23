/* Copyright (C) 2026 lvyrana · SPDX-License-Identifier: AGPL-3.0-only */
/* global Zotero, PaperMind, PaperMindReaderContext, IOUtils, PathUtils */
var PaperMindWorkspace = {
  boardSections: ['背景', '方法', '发现', '局限与启发'],
  quizTopics: ['研究问题', '研究方法', '主要发现', '证据边界'],
  quizSteps: ['摸底', '新题', '复习', '讲解', '简化', '进阶', '答对', '再想想', '待核对'],
  cardTranslatePref: 'extensions.papermind.cardTranslate',
  contextLimit: 130000,

  install(sidebar) {
    this.sidebar = sidebar
    sidebar.SHOW_WORKSPACE = true
    const legacyRender = sidebar.render.bind(sidebar)
    sidebar.render = (...args) => sidebar.SHOW_WORKSPACE ? this.render(...args) : legacyRender(...args)
    const legacyRun = sidebar.run.bind(sidebar)
    sidebar.run = (session, action, win) => sidebar.SHOW_WORKSPACE && action !== 'translate'
      ? this.run(session, action, win) : legacyRun(session, action, win)
    const mount = sidebar.mountWindow.bind(sidebar)
    sidebar.mountWindow = win => {
      const view = mount(win)
      if (view && !view.contextTimer) view.contextTimer = win.setInterval(() => {
        if (!view.open) return
        try {
          sidebar.syncWindow(win)
          const session = sidebar.sessionFor(sidebar.activeItem(win))
          if (!session) return
          const active = PaperMindReaderContext.active(win, session.paper)
          // A page number can appear before PDF.js exposes the document.
          const marker = active ? `${active.reader.tabID}:${active.attachment.key}:${active.page}:${active.pdf?.numPages}` : ''
          if (view.marker !== marker) {
            view.marker = marker
            const source = sidebar.sourceFor(session, win)
            if (source && (!active || source.attachmentKey !== active.attachment.key || (active.page && source.page !== active.page))) {
              sidebar.setSource(session, win, null)
            }
            sidebar.refresh(session)
          }
        } catch (error) { PaperMind.log('reader context refresh failed: ' + error.message) }
      }, 750)
      return view
    }
    const remove = sidebar.removeFromWindow.bind(sidebar)
    sidebar.removeFromWindow = win => {
      const view = sidebar.windows.get(win)
      if (view?.contextTimer) win.clearInterval(view.contextTimer)
      remove(win)
    }
  },

  state(session) {
    return session.workspace ||= { loaded: false, loading: null, revision: 0, savedRevision: 0,
      cards: [], board: [], mode: 'read', guide: null, quiz: [], quizDraft: '', storageError: '', writeQueue: Promise.resolve(), translating: new Set() }
  },

  autoTranslate() { return Zotero.Prefs.get(this.cardTranslatePref, true) !== false },
  mostlyChinese(text) { return (String(text).match(/[\u4e00-\u9fff]/g) || []).length > String(text).length * 0.3 },

  // Excerpt cards keep the original text and its translation together, so a
  // translation read in the PDF is not lost once the popup closes.
  async translateCard(session, card, manual = false, win = Zotero.getMainWindow()) {
    const w = this.state(session), text = card.content
    w.translating ||= new Set()
    if (w.translating.has(card) || card.translation || this.mostlyChinese(text)) return
    if (!manual && (!this.autoTranslate() || PaperMind.ai?.config?.().mode !== 'api')) return
    if (text.length > 3000) {
      if (manual) { session.error = '原文超过 3000 字，请缩短卡片后再生成译文。'; this.sidebar.refresh(session) }
      return
    }
    if (manual && !await PaperMind.ai.ensure(win)) return
    w.translating.add(card); this.sidebar.refresh(session)
    const controller = new win.AbortController(), timer = win.setTimeout(() => controller.abort(), 90000)
    try {
      const data = await PaperMind.ai.request(win, '/api/translate', { text }, controller.signal)
      if (!data.ok || !data.translated) throw new Error(data.error || '没有收到译文。')
      // An edit during the request makes this translation stale.
      if (card.content === text && w.cards.includes(card)) {
        card.translation = String(data.translated).slice(0, 10000)
        await this.persist(session, false)
      }
    } catch (error) {
      session.error = '卡片译文未生成：' + (controller.signal.aborted ? '等待超时' : error.message) + '。可在卡片上点「补译文」重试。'
    } finally { win.clearTimeout(timer); w.translating.delete(card); this.sidebar.refresh(session) }
  },

  // 0.9 kept one reading result apart from the chat; it now joins the timeline.
  foldGuide(session, guide) {
    if (!guide) return
    if (session.messages.some(message => message.role === 'assistant' && message.content === guide.content)) return
    const question = guide.question || '带读'
    session.messages.push({ role: 'user', content: question, display: question, kind: 'read' }, { ...guide, role: 'assistant', kind: 'read' })
  },

  startHint(session, active, source = session.source) {
    const w = this.state(session)
    if (!w.loaded || session.busy || w.cards.length || w.board.length || w.quiz.length
      || session.messages.length || source || session.draft.trim()) return null
    if (String(session.paper.getField('abstractNote') || '').trim()) {
      return { action: 'abstract', text: '先点「读摘要」，了解研究问题和主要结论。' }
    }
    if (active?.pdf) {
      return { action: 'map', text: '条目没有摘要，先点「阅读路线」，从 PDF 正文梳理阅读顺序。' }
    }
    return { action: null, text: '条目没有摘要，先打开这篇的 PDF，等待文字加载后再点「阅读路线」。' }
  },

  async diagnostics(win) {
    try {
      const session = this.sidebar.sessionFor(this.sidebar.activeItem(win))
      if (!session) return { activePaper: false }
      const active = PaperMindReaderContext.active(win, session.paper)
      const context = await PaperMindReaderContext.collect(active)
      const w = this.state(session)
      return { activePaper: true, pdfAvailable: Boolean(active?.pdf), page: context.page,
        totalPages: active?.pdf?.numPages || 0, currentPageCharacters: context.currentText.length,
        contextCharacters: context.pages.length, coverage: context.coverage, extractionError: context.firstError || null,
        recordsLoaded: w.loaded, storageError: w.storageError || null }
    } catch (error) { return { error: error.message } }
  },

  // Legacy local-only filename prefix from v0.8-v0.10 (hashed locally only; never used for network requests).
  legacyStoragePrefix: 'https://papermindapp.com',

  async recordName(key) {
    const win = Zotero.getMainWindow()
    const digest = await win.crypto.subtle.digest('SHA-256', new win.TextEncoder().encode(key))
    const name = Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('')
    return name + '.json'
  },

  async hashPath(key) {
    const dir = PathUtils.join(Zotero.Profile.dir, 'papermind-reading')
    await IOUtils.makeDirectory(dir, { ignoreExisting: true, permissions: 0o700 })
    return PathUtils.join(dir, await this.recordName(key))
  },

  async path(session) {
    return this.hashPath(session.key)
  },

  async legacyPath(session) {
    return session.key.startsWith('|') ? this.hashPath(this.legacyStoragePrefix + session.key) : null
  },

  async load(session) {
    const w = this.state(session)
    if (w.loaded) return
    if (w.loading) return w.loading
    w.loading = (async () => {
      try {
        const path = await this.path(session)
        let sourcePath = await IOUtils.exists(path) ? path : null
        if (!sourcePath) {
          const legacy = await this.legacyPath(session)
          if (legacy && await IOUtils.exists(legacy)) sourcePath = legacy
        }
        if (sourcePath) {
          const data = await IOUtils.readJSON(sourcePath)
          const texts = values => Array.isArray(values) && values.every(x => x && typeof x.content === 'string')
          if (data.version !== 1 || !texts(data.cards) || !texts(data.board) || !texts(data.messages)
            || (data.quiz && !texts(data.quiz)) || (data.guide && typeof data.guide.content !== 'string')) throw new Error('阅读记录格式无法识别，未覆盖原文件。')
          w.cards = data.cards; w.board = data.board
          session.messages = data.messages
          this.foldGuide(session, data.guide); w.guide = null
          w.quiz = Array.isArray(data.quiz) ? data.quiz : []
          w.boardExport = data.boardExport || null
          session.draft = String(data.draft || '')
        }
        w.loaded = true
        w.storageError = ''
      } catch (error) { w.storageError = '本地记录未能读取：' + error.message }
      finally { w.loading = null; this.sidebar.refresh(session) }
    })()
    return w.loading
  },

  async persist(session, refresh = true) {
    const w = this.state(session)
    if (!w.loaded) throw new Error('本地记录尚未载入，未覆盖已有数据。')
    const revision = ++w.revision
    const data = JSON.parse(JSON.stringify({ version: 1, cards: w.cards, board: w.board,
      messages: session.messages, guide: w.guide, quiz: w.quiz, draft: session.draft, boardExport: w.boardExport }))
    const task = w.writeQueue.catch(() => {}).then(async () => {
      const path = await this.path(session)
      await IOUtils.writeJSON(path, data, { tmpPath: path + '.tmp', mode: 'overwrite', permissions: 0o600 })
      w.savedRevision = revision; w.storageError = ''
    })
    w.writeQueue = task
    try { await task } catch (error) { w.storageError = '本地保存失败，当前内容仍在窗口中：' + error.message }
    if (refresh || w.storageError) this.sidebar.refresh(session)
  },

  sameSource(left, right) {
    if (!left || !right) return !left && !right
    // Backup restore can reorder fields and omit display-only page labels.
    return ['text', 'page', 'attachmentKey', 'libraryID'].every(key => (left[key] ?? null) === (right[key] ?? null))
  },

  async capture(session, message, win = Zotero.getMainWindow()) {
    const source = (message ? message.source : this.sidebar.sourceFor(session, win)) || null
    await this.load(session)
    const w = this.state(session)
    if (!w.loaded) return
    const text = message ? message.content : source?.text
    if (!text) { session.error = '先划选原文，或生成一条带读结果。'; this.sidebar.refresh(session); return }
    const origin = message ? (message.origin || 'AI 解读') : '原文'
    if (!w.cards.some(card => card.content === text && card.origin === origin
      && card.readingPage === message?.readingPage && this.sameSource(card.source, source))) {
      const card = { id: win.crypto.randomUUID(), content: text,
        title: message?.question || '原文摘录', source: source ? { ...source } : null,
        readingPage: message?.readingPage, origin, created: new Date().toISOString() }
      w.cards.push(card)
      await this.persist(session)
      if (!message) void this.translateCard(session, card, false, win)
    }
    session.status = '已存为卡片，可在「卡片」中查看。'; this.sidebar.refresh(session)
  },

  maxBackupBytes: 15 * 1024 * 1024,

  backup(session) {
    const w = this.state(session)
    if (!w.loaded || w.storageError) throw new Error('本地记录尚未成功载入或保存，请先处理保存错误。')
    const packet = { format: 'litfinch-reading', version: 1, exportedAt: new Date().toISOString(),
      paper: { key: session.paper.key, title: session.paper.getField('title') },
      record: { version: 1, cards: w.cards, board: w.board, messages: session.messages, guide: w.guide,
        quiz: w.quiz, draft: session.draft } }
    // Do not mark a backup as complete if our own restore would reject it.
    this.validateBackup(packet, session)
    const { TextEncoder } = Zotero.getMainWindow()
    if (new TextEncoder().encode(JSON.stringify(packet)).byteLength > this.maxBackupBytes) {
      throw new Error('本篇备份超过 15 MB，未导出。')
    }
    return packet
  },

  validateBackup(packet, session) {
    if (packet?.format !== 'litfinch-reading' || packet.version !== 1 || packet.paper?.key !== session.paper.key) {
      throw new Error('备份格式或 Zotero 条目编号不匹配。请打开原条目后恢复。')
    }
    const data = packet.record
    if (!data || data.version !== 1 || typeof data.draft !== 'string' || data.draft.length > 100000) throw new Error('阅读备份内容无效。')
    const intact = (text, limit) => {
      if (text.length > limit) throw new Error('备份中的字段过长，操作已取消。')
      return text
    }
    const clean = value => {
      if (!value || typeof value.content !== 'string' || value.content.length > 200000) throw new Error('阅读备份中的文字记录无效。')
      const next = { content: value.content }
      for (const key of ['id', 'title', 'question', 'display', 'coverage', 'origin', 'section', 'created', 'createdAt', 'translation', 'kind']) {
        if (typeof value[key] === 'string') next[key] = intact(value[key], key === 'translation' ? 200000 : 10000)
      }
      if (Number.isSafeInteger(value.readingPage) && value.readingPage > 0) next.readingPage = value.readingPage
      if (['user', 'assistant'].includes(value.role)) next.role = value.role
      if (this.quizTopics.includes(value.quizTopic) && this.quizSteps.includes(value.quizStep)) {
        next.quizTopic = value.quizTopic
        next.quizStep = value.quizStep
      }
      const source = value.source
      if (source && typeof source.text === 'string' && /^[A-Z0-9]{8}$/.test(source.attachmentKey || '')) {
        next.source = { text: intact(source.text, 200000), attachmentKey: source.attachmentKey,
          libraryID: session.paper.libraryID, page: Number.isInteger(source.page) && source.page > 0 ? source.page : null }
        if (typeof source.pageLabel === 'string') next.source.pageLabel = intact(source.pageLabel, 10000)
      }
      return next
    }
    const result = { version: 1, draft: data.draft, guide: data.guide ? clean(data.guide) : null, boardExport: null }
    for (const key of ['cards', 'board', 'messages', 'quiz']) {
      if (!Array.isArray(data[key]) || data[key].length > 10000) throw new Error('阅读备份记录列表无效。')
      result[key] = data[key].map(clean)
    }
    return result
  },

  async restore(session, packet) {
    const data = this.validateBackup(packet, session), w = this.state(session)
    if (!w.loaded || session.busy) throw new Error('请等待当前操作完成后恢复。')
    await w.writeQueue
    const path = await this.path(session)
    const legacy = await this.legacyPath(session)
    // Keep the previous state even when the user restores the wrong revision.
    const prior = await IOUtils.exists(path) ? path : (legacy && await IOUtils.exists(legacy) ? legacy : null)
    if (prior) await IOUtils.copy(prior, path + '.before-restore-' + Date.now() + '.json', { noOverwrite: true })
    await IOUtils.writeJSON(path, data, { tmpPath: path + '.tmp', mode: 'overwrite', permissions: 0o600 })
    Object.assign(w, { cards: data.cards, board: data.board, guide: null, quiz: data.quiz, boardExport: null, storageError: '' })
    w.interrupted = null; w.coverage = ''; w.quizDraft = ''
    session.status = ''; session.error = ''
    session.messages = data.messages; session.draft = data.draft
    this.foldGuide(session, data.guide)
    this.sidebar.refresh(session)
  },

  readingSections(session) {
    const w = this.state(session)
    const pairs = rows => rows.flatMap((m, i) => m.role === 'assistant'
      ? [{ ...m, prompt: rows[i - 1]?.role === 'user' ? rows[i - 1] : null }] : [])
    return [
      ['cards', '卡片', w.cards], ['messages', '带读与问答', pairs(session.messages)],
      ['quiz', '自测', pairs(w.quiz)], ['board', '汇报素材', w.board],
    ]
  },

  readingText(session, options) {
    const markdown = options.format === 'md'
    const title = session.paper.getField('title') || session.paper.key
    const lines = [(markdown ? '# ' : '') + title]
    for (const [key, label, rows] of this.readingSections(session)) {
      if (!options.include.includes(key) || !rows.length) continue
      lines.push('', (markdown ? '## ' : '') + label)
      rows.forEach((row, index) => {
        const question = row.prompt?.display || row.prompt?.content?.split('\n所选原文：')[0]
        const name = key === 'quiz'
          ? (this.quizAnswerText(row.prompt, row) || (row.quizTopic ? row.quizTopic + ' · ' + row.quizStep : '自测题'))
          : question || row.title || row.section || row.origin || label
        const page = row.source?.page || row.readingPage
        const ref = options.pages && Number.isInteger(page) && page > 0
          ? (row.source?.page ? ' · 第 ' : ' · 提问时停在第 ') + page + ' 页' : ''
        lines.push('', (markdown ? '### ' : '') + (index + 1) + '. ' + name + ref, '', row.content)
        if (key === 'cards' && options.translations && row.translation) lines.push('', '译文', row.translation)
      })
    }
    if (lines.length === 1) throw new Error('请选择有记录的内容。')
    return lines.join('\n') + '\n'
  },

  async transfer(session, win, importing, options = null) {
    const requireCurrent = () => {
      if (session.paper.deleted || this.sidebar.sessionFor(session.paper) !== session) throw new Error('文献或账号已变更，请重新选择。')
      if (session.busy || !this.state(session).loaded) throw new Error('请等待当前操作完成。')
    }
    try {
      await this.load(session)
      requireCurrent()
      const { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs')
      const picker = new FilePicker()
      const ext = options ? (options.format === 'md' ? 'md' : 'txt') : 'json'
      const title = importing ? '恢复本篇阅读记录' : options ? '导出阅读笔记' : '导出本篇完整阅读记录'
      picker.init(win, title, importing ? picker.modeOpen : picker.modeSave)
      picker.appendFilter(title, '*.' + ext)
      picker.defaultExtension = ext
      picker.defaultString = 'litfinch-' + session.paper.key + '.' + ext
      if (await picker.show() === picker.returnCancel) return ''
      requireCurrent()
      if (importing) {
        if ((await IOUtils.stat(picker.file)).size > this.maxBackupBytes) throw new Error('备份文件超过 15 MB，未导入。')
        const packet = await IOUtils.readJSON(picker.file)
        this.validateBackup(packet, session)
        if (!Services.prompt.confirm(win, '恢复阅读记录', '恢复《' + session.paper.getField('title') + '》的阅读记录？现有记录将另存一份本机备份。')) return ''
        requireCurrent()
        await this.restore(session, packet)
        session.status = '已恢复本篇阅读记录。'
      } else {
        await this.state(session).writeQueue
        requireCurrent()
        const settings = { tmpPath: picker.file + '.tmp', mode: 'overwrite', permissions: 0o600 }
        if (options) {
          await IOUtils.writeUTF8(picker.file, this.readingText(session, options), settings)
          return '已导出阅读笔记。'
        } else {
          await IOUtils.writeJSON(picker.file, this.backup(session), settings)
          return '已导出完整备份。'
        }
      }
      session.error = ''
    } catch (error) { return error.message }
    this.sidebar.refresh(session)
    return session.status
  },

  async toBoard(session, item, section) {
    await this.load(session)
    const w = this.state(session)
    if (!w.loaded || !this.boardSections.includes(section)) return
    const origin = item.origin || 'AI 解读'
    if (!w.board.some(x => x.section === section && x.content === item.content && x.origin === origin
      && x.readingPage === item.readingPage && this.sameSource(x.source, item.source))) {
      w.board.push({ id: Zotero.getMainWindow().crypto.randomUUID(), section, content: item.content,
        source: item.source ? { ...item.source } : null, origin, readingPage: item.readingPage,
        ...(item.translation ? { translation: item.translation } : {}) })
      await this.persist(session)
    }
    w.mode = 'board'; this.sidebar.refresh(session)
  },

  async exportBoard(session, editable) {
    const w = this.state(session)
    if (!w.board.length) return
    const content = this.boardSections.map(section => section + '\n' + w.board.filter(x => x.section === section)
      .map(x => `【${x.origin || '阅读记录'}】${x.content}`
        + (x.readingPage ? `\n提问时停在第 ${x.readingPage} 页` : '')
        + (x.translation ? `\n译文：${x.translation}` : '') + (x.source ? `\n原文：${this.sidebar.sourceURL(x.source)}` : '')).join('\n\n')).join('\n\n')
    const message = w.boardExport?.content === content ? w.boardExport : { question: '单篇汇报', content, source: null, origin: '单篇汇报' }
    w.boardExport = message
    await this.sidebar.saveNote(session, message, editable)
    await this.persist(session)
  },

  quizAnswerText(input, reply) {
    if (reply?.question !== '核对回答' || !input) return ''
    return '我的回答：' + (input.display || input.content.replace(/^核对我对上一题的回答，.*?我的回答：/, ''))
  },

  // Derive the map from completed turns so old records and restored backups need no migration.
  quizMap(rows) {
    const topics = this.quizTopics.map(name => ({ name, last: 0, independent: 0, status: '未练习' }))
    let turn = 0, independent = false, reviewing = false
    for (const row of rows) {
      if (row.role !== 'assistant' || !this.quizSteps.includes(row.quizStep)) continue
      const topic = topics.find(t => t.name === row.quizTopic)
      if (!topic) continue
      if (['摸底', '新题', '复习'].includes(row.quizStep)) {
        topic.last = ++turn
        independent = true
        reviewing = row.quizStep === '复习'
        if (topic.status === '未练习') topic.status = '练习中'
        continue
      }
      if (row.quizStep === '答对') {
        if (independent) topic.independent++
        if (independent || !topic.independent) topic.status = topic.independent >= 2 ? '复习通过' : independent ? '独立答对' : '提示后答对'
      } else if (['讲解', '简化', '再想想'].includes(row.quizStep)) {
        topic.independent = 0
        topic.status = '待复习'
      }
      independent = row.quizStep === '进阶' && independent
    }
    // Revisit difficult material after two intervening questions, independent answers later.
    const oldest = [...topics].sort((a, b) => a.last - b.last)
    const due = oldest.find(t => ['待复习', '提示后答对'].includes(t.status) && turn - t.last >= 2)
    const next = (!reviewing && due) || oldest.find(t => !t.last) || due || oldest[0]
    return { topics, next }
  },

  quizPlan(rows, action, prompt) {
    const { topics, next } = this.quizMap(rows)
    const last = rows.at(-1)
    const topic = action === 'quiz' ? next : topics.find(t => t.name === last?.quizTopic)
    const name = topic?.name || '上一题'
    const step = !topics.some(t => t.last) ? '摸底' : next.last ? '复习' : '新题'
    const needsHelp = action === 'quizAnswer' && /没[听看弄搞]?懂|[听看]不懂|不明白|我.{0,6}(不懂|不会|不知道|卡住)|^(不会|不懂|不知道)|直接(讲|告诉我|说答案)/.test(prompt)
    const stuck = action === 'quizAnswer' && last?.quizStep === '再想想'
    const instructions = {
      quiz: [step, step === '摸底' ? '先用一个不需要掌握术语的具体问题摸底，从本文想弄清什么开始。'
        : step === '复习' ? '间隔复习。围绕上次的难点换个情境或问法，先让读者独立回想，不提前给提示。'
          : '换一个知识点。参考之前作答调整难度，先不要给答案。'],
      quizExplain: ['讲解', '直接讲解上一题，先说答案和原文依据，再用一个更容易的问题帮我理解。'],
      quizEasier: ['简化', '简单一点。先解释必要术语，再把刚才的问题缩小到一步。'],
      quizHarder: ['进阶', '难一点。沿用当前知识点，换成一个需要判断或应用的问题。'],
      quizAnswer: ['待核对', '核对下面的作答。首行只写一个标记：【答对】有原文支持且推理正确；【再想想】部分正确或有误；【讲解】需要直接解释；【待核对】材料不足。换行后写给读者的反馈。\n我的回答：' + prompt],
    }
    const [quizStep, task] = needsHelp ? ['讲解', '我卡住了，先直接解释，结合本文举例。\n我的疑问：' + prompt] : instructions[action]
    const previous = action === 'quiz' && next.last && rows.filter(r => r.quizTopic === name && r.role === 'assistant').slice(-2)
    const review = previous ? '上次练习（仅作参考）：' + previous.map(r => r.content.slice(0, 250)).join(' / ') + '\n' : ''
    const level = action === 'quiz' && last ? (last.quizStep === '答对' ? '试着提高一步，考判断。' : '先从具体事实问起。') : ''
    const hint = stuck ? '刚才已追问过。若这次仍不完整，标记【讲解】并直接解释，不再连续反问。' : ''
    const message = '本篇自测 · ' + name + '。一次只问一题。\n' + review + level + hint + task
    return { quizTopic: topic?.name, quizStep, message, display: action === 'quizAnswer' ? prompt : name + ' · ' + quizStep }
  },

  quizActive(rows) {
    const last = rows.at(-1)
    return last?.role === 'assistant' && this.quizTopics.includes(last.quizTopic) && this.quizSteps.includes(last.quizStep)
  },

  quizReply(text, plan, streaming = false) {
    const value = text.trimStart()
    if (streaming && value.startsWith('【') && !value.includes('】') && value.length < 12) return ''
    const marker = value.match(/^【(答对|再想想|讲解|待核对)】\s*/)
    if (!streaming && marker && plan.quizStep === '待核对') plan.quizStep = marker[1]
    return marker ? value.slice(marker[0].length) : value
  },

  async run(session, action, win) {
    if (session.busy) return
    const w = this.state(session)
    const quiz = action.startsWith('quiz')
    const prompt = (quiz ? action === 'quizAnswer' ? w.quizDraft : '' : session.draft).trim()
    const selection = this.sidebar.sourceFor(session, win)
    const source = !quiz && !['abstract', 'map', 'page'].includes(action) && selection ? { ...selection } : null
    const active = action === 'abstract' ? null : PaperMindReaderContext.active(win, session.paper)
    const activeSnapshot = active ? { ...active } : null
    const controller = new win.AbortController()
    const request = ++session.request
    w.interrupted = null
    session.busy = true; session.controller = controller; session.error = ''; session.status = action === 'abstract' ? '正在读取条目摘要…' : '正在读取本地论文…'
    this.sidebar.refresh(session)
    const current = () => request === session.request && this.sidebar.sessionFor(session.paper) === session && !controller.signal.aborted
    let timer
    try {
      await this.load(session)
      if (!w.loaded) throw new Error(w.storageError)
      if (!current()) return
      if (!await PaperMind.ai.ensure(win)) return
      if (!current()) return
      if (action === 'chat' && !prompt) throw new Error('先写下想问的问题。')
      const continuing = quiz && this.quizActive(w.quiz)
      if (quiz && action !== 'quiz' && !continuing) throw new Error('请先开始本篇自测。')
      if (action === 'quizAnswer' && !prompt) throw new Error('先回答当前自测问题。')
      const plan = quiz ? this.quizPlan(w.quiz, action, prompt) : null
      const search = quiz ? [plan.quizTopic, continuing ? w.quiz.at(-1).content.slice(-350) : '', prompt].join(' ') : prompt + ' ' + (source?.text || '')
      if (action === 'guide' && !source?.text) throw new Error('请先在 PDF 中划选文字。')
      if ((source?.text.length || 0) > 6000) throw new Error('选段超过 6000 字，请缩小选区。')
      if (source && activeSnapshot && source.attachmentKey !== activeSnapshot.attachment.key) throw new Error('选段属于另一附件，请重新划选。')
      const paper = PaperMind.buildPaper(session.paper)
      if (action === 'abstract' && !paper.abstract.trim()) throw new Error('条目没有摘要，可使用阅读路线或读当前页。')
      timer = win.setTimeout(() => controller.abort(), 90000)
      const context = action === 'abstract' ? { page: null, currentText: '', pages: '', coverage: '依据条目摘要' }
        : await PaperMindReaderContext.collect(activeSnapshot, search, controller.signal, { allowWhole: !w.partialContext })
      if (!current()) return
      if (action === 'page' && !context.currentText.trim()) throw new Error('当前页没有可读取的文字层。仍可划选可用文字，或读摘要。')
      if (!paper.abstract && !context.currentText && !context.pages.replace(/^\[读取范围[^\n]*\]\n?/, '').trim() && !source?.text) throw new Error('尚未读到论文文字，请等待 PDF 加载后重试。')
      const instructions = {
        // Readers want depth without filler: tasks ask for concrete content, not a word count.
        map: '为这篇论文制定阅读路线：先说明文献类型和研究问题，再给出阅读顺序，每一步说清先读哪一部分、在那里要弄明白什么具体问题（变量、设计、关键数字），以及读懂的标准。依据全文实际内容，不预设文章一定是临床试验。',
        abstract: '带读这篇论文的摘要。',
        page: `带读当前页（PDF 第 ${context.page} 页）。先说这一页在全文里承担什么任务，再按内容块讲清：作者在这里做了什么、给了哪些具体信息（变量、量表、样本、数字、统计方法），这些信息意味着什么，读者要抓住什么。术语第一次出现时用一句大白话解释，并落回本文的具体用法。只讲这一页的内容，其他页用于帮助理解。不逐句复述原文，不写空泛总结。`,
        guide: '精读选中的这段原文：先说这段的主干意思，再拆开讲其中关键的术语、变量、统计表达或数字在本文中的具体含义，最后说明这段在全文论证中起什么作用、和哪些部分相呼应。区分作者陈述与推断。不逐句复述原文。',
      }
      const history = continuing ? w.quiz.slice(Math.max(0, w.quiz.findIndex(m => m.quizStep === '摸底') - 1)) : action === 'chat' ? session.messages : []
      const userMessage = (plan?.message || instructions[action] || prompt).slice(0, 2000)
      const cards = quiz ? w.cards.slice(-6).map(x => x.content).join('\n').slice(0, 2500) : ''
      const paperFields = { paper_title: paper.title.slice(0, 500), paper_abstract: paper.abstract.slice(0, 5000) }
      const payload = action === 'abstract' ? { ...paperFields, mode: 'abstract' } : { ...paperFields,
        paper_rowid: 0, message: userMessage,
        history: history.slice(-8).map(({ role, content }) => ({ role, content: content.slice(0, 8000) })),
        current_page: context.page, current_page_text: context.currentText,
        paper_pages: (context.pages + (cards ? '\n[个人阅读卡片，可能含推断，需回原文核对]\n' + cards : '')).slice(0, this.contextLimit),
        quote: source ? { text: source.text.slice(0, 4000), page: source.page } : null }
      if (quiz) payload.mode = 'tutor'
      const question = ({ map: '阅读路线', abstract: '摘要带读', page: `第 ${context.page} 页带读`, guide: '精读这段', quizAnswer: '核对回答' })[action] || plan?.display || prompt
      // Show the answer as it arrives; only the finished answer is saved.
      const target = quiz ? 'quiz' : 'read'
      w.mode = target; w.streaming = { request, mode: target, question, prompt: action === 'chat' ? prompt : '', text: '' }
      session.status = '正在生成…'; w.coverage = context.coverage; this.sidebar.refresh(session)
      const onDelta = text => {
        if (!current() || w.streaming?.request !== request) return
        w.streaming.text = quiz ? this.quizReply(text, plan, true) : text
        // Streaming resets the wait limit; only a stalled service times out.
        win.clearTimeout(timer); timer = win.setTimeout(() => controller.abort(), 90000)
        if (w.streamTimer?.request !== request) {
          if (w.streamTimer) win.clearTimeout(w.streamTimer.id)
          const id = win.setTimeout(() => {
            if (w.streamTimer?.request !== request) return
            w.streamTimer = null
            if (current()) this.sidebar.refresh(session)
          }, 100)
          // The request owns its coalesced refresh. An older request must not
          // clear a newer retry's timer while its promise is unwinding.
          w.streamTimer = { request, id }
        }
      }
      let data
      try { data = await PaperMind.ai.request(win, '/api/chat', payload, controller.signal, onDelta) }
      catch (error) {
        if (error.code !== 'CONTEXT_TOO_LONG' || w.partialContext || action === 'abstract') throw error
        // The model cannot take the whole paper: retry once with selected pages and
        // remember it for this paper, so later questions do not fail first.
        const smaller = await PaperMindReaderContext.collect(activeSnapshot, search, controller.signal, { allowWhole: false })
        if (!current()) return
        payload.paper_pages = (smaller.pages + (cards ? '\n[个人阅读卡片，可能含推断，需回原文核对]\n' + cards : '')).slice(0, this.contextLimit)
        w.coverage = smaller.coverage; context.coverage = smaller.coverage
        data = await PaperMind.ai.request(win, '/api/chat', payload, controller.signal, onDelta)
        if (current() && data.ok && data.reply) w.partialContext = true
      }
      if (!current()) return
      if (!data.ok || !data.reply) throw new Error(data.error || data.reply || '没有收到内容，请重试。')
      w.streaming = null
      const pageSource = action === 'page' && activeSnapshot && context.page ? { text: context.currentText, page: context.page,
        attachmentKey: activeSnapshot.attachment.key, libraryID: activeSnapshot.attachment.libraryID } : null
      const result = { role: 'assistant', content: String(data.reply), question,
        source: source || pageSource, coverage: context.coverage }
      // A reader's position says nothing about the evidence behind a whole-paper answer.
      if (action === 'chat' && !source && context.page) result.readingPage = context.page
      if (quiz) {
        result.content = this.quizReply(result.content, plan)
        if (!result.content.trim()) throw new Error('没有收到自测内容，请重试。')
        result.quizTopic = plan.quizTopic
        result.quizStep = plan.quizStep
        w.quiz.push({ role: 'user', content: plan.display, display: plan.display }, result); w.mode = 'quiz'
        if (action === 'quizAnswer' && w.quizDraft.trim() === prompt) w.quizDraft = ''
      } else if (action === 'chat') {
        session.messages.push({ role: 'user', content: prompt + (source ? '\n所选原文：' + source.text : ''), display: prompt }, result)
        if (session.draft.trim() === prompt) session.draft = ''
      } else {
        // Reading results join the same timeline, so follow-up questions see them as history.
        session.messages.push({ role: 'user', content: question, display: question, kind: 'read' }, { ...result, kind: 'read' })
      }
      session.status = ''; await this.persist(session)
    } catch (error) {
      if (request === session.request && w.streaming?.request === request && w.streaming.text
        && this.sidebar.sessionFor(session.paper) === session) {
        // Display only. Never persist a fragment or append it to the next prompt.
        w.interrupted = { mode: w.streaming.mode, text: w.streaming.text }
      }
      if (request === session.request) session.error = controller.signal.aborted ? '已停止或等待超时，可重试。' : error.message
    } finally {
      if (timer) win.clearTimeout(timer)
      if (w.streamTimer?.request === request) {
        win.clearTimeout(w.streamTimer.id)
        w.streamTimer = null
      }
      if (w.streaming?.request === request) w.streaming = null
      if (request === session.request) { session.busy = false; session.controller = null; this.sidebar.refresh(session) }
    }
  },

  renderToggles(parent, el) {
    el('h3', '划词与卡片', parent)
    for (const [label, pref, checked] of [
      ['划词时显示「翻译」按钮', this.sidebar.popupTranslatePref, this.sidebar.showPopupTranslate()],
      ['划词存卡片时自动附中文译文', this.cardTranslatePref, this.autoTranslate()],
    ]) {
      const row = el('label', null, parent, 'pmw-check')
      const box = el('input', null, row); box.type = 'checkbox'; box.checked = checked
      el('span', label, row)
      box.addEventListener('change', () => Zotero.Prefs.set(pref, box.checked, true))
    }
  },

  async renderReadingData(parent, el, button, attached, win) {
    const selection = el('div', null, parent, 'pmw-paper-select')
    const body = el('div', null, parent)
    const status = el('div', null, parent, 'pmw-muted')
    status.setAttribute('role', 'status')
    let generation = 0
    const show = async session => {
      const request = ++generation
      body.replaceChildren()
      status.textContent = ''
      if (!session) return
      await this.load(session)
      if (request !== generation || !parent.isConnected) return
      const w = this.state(session)
      if (!w.loaded) { status.textContent = w.storageError || '读取失败'; return }
      const run = async (importing, options) => {
        const result = await this.transfer(session, parent.ownerDocument.defaultView, importing, options)
        if (request !== generation || !parent.isConnected) return
        if (importing && result) await show(session)
        status.textContent = result
      }
      el('h4', '导出阅读笔记', body)
      const choices = el('div', null, body, 'pmw-choices')
      const option = (row, name, checked, count) => {
        const label = el('label', null, row)
        const box = el('input', null, label)
        box.type = 'checkbox'
        box.checked = checked
        box.disabled = count === 0
        el('span', name, label)
        if (count != null) el('span', String(count), label, 'pmw-count')
        return box
      }
      const sections = this.readingSections(session)
      const types = sections.map(([key, name, rows]) => [key, option(choices, name, !!rows.length, rows.length)])
      const selected = () => types.filter(([, box]) => box.checked).map(([key]) => key)
      const extras = el('div', null, body, 'pmw-extras')
      const pages = option(extras, '附页码', true)
      const translations = option(extras, '附卡片译文', true)
      const tools = el('div', null, body, 'pmw-actions')
      const format = el('select', null, tools)
      format.setAttribute('aria-label', '导出格式')
      el('option', 'Markdown (.md)', format).value = 'md'
      el('option', '纯文本 (.txt)', format).value = 'txt'
      const save = button(tools, '导出笔记', () => run(false, {
        format: format.value, include: selected(), pages: pages.checked, translations: translations.checked,
      }))
      save.className = 'pmw-primary'
      const sync = () => {
        const keys = selected()
        save.disabled = !keys.length || session.busy
        translations.disabled = !keys.includes('cards') || !w.cards.some(row => row.translation)
        pages.disabled = !sections.some(([key, , rows]) => keys.includes(key) && rows.some(row => row.source?.page || row.readingPage))
      }
      choices.addEventListener('change', sync)
      sync()
      if (!sections.some(([, , rows]) => rows.length)) status.textContent = '本篇暂无可导出的笔记。'
      const backup = el('div', null, body, 'pmw-backup')
      el('h4', '备份与恢复', backup)
      el('p', '完整备份包含本篇全部阅读记录和未发送的提问草稿。恢复时请选择原条目的 JSON 备份。', backup, 'pmw-muted')
      const actions = el('div', null, backup, 'pmw-actions')
      button(actions, '导出本篇完整阅读记录', () => run(false), session.busy || !!w.storageError)
      button(actions, '恢复本篇阅读记录', () => run(true), session.busy || !!w.storageError)
    }
    if (attached) {
      el('strong', attached.paper.getField('title'), selection)
      await show(attached)
    } else {
      const list = el('select', null, selection)
      list.setAttribute('aria-label', '选择文献')
      list.disabled = true
      const placeholder = el('option', '正在读取文献…', list)
      placeholder.value = ''
      try {
        const memory = PaperMind.memory
        const identity = memory.identity()
        const matches = await memory.records(identity)
        if (!parent.isConnected) return
        if (identity !== memory.identity()) {
          placeholder.textContent = '账号已变更，请重新打开设置'
          return
        }
        const current = this.sidebar.resolvePaper(this.sidebar.activeItem(win))
        const papers = new Map(matches.map(({ paper }) => [paper.key, paper])
          .sort(([, a], [, b]) => String(a.getField('title')).localeCompare(String(b.getField('title')))))
        if (current && !current.deleted && current.libraryID === Zotero.Libraries.userLibraryID) {
          papers.set(current.key, current)
        }
        placeholder.textContent = papers.size ? '选择个人库中的文献' : '个人库暂无阅读记录'
        for (const [key, paper] of papers) el('option', paper.getField('title') || key, list).value = key
        list.disabled = !papers.size
        const selectPaper = async () => {
          const paper = papers.get(list.value)
          if (identity !== memory.identity() || paper?.deleted) {
            list.disabled = true
            await show(null)
            status.textContent = '文献或账号已变更，请重新打开设置。'
            return
          }
          list.title = paper?.getField('title') || ''
          await show(paper ? this.sidebar.sessionFor(paper) : null)
        }
        list.addEventListener('change', selectPaper)
        if (current && papers.get(current.key) === current) list.value = current.key
        else if (papers.size) list.value = papers.keys().next().value
        await selectPaper()
      } catch {
        placeholder.textContent = '文献列表暂不可用'
        status.textContent = '可在相应论文阅读台的「阅读数据」中导出和恢复。'
      }
    }
  },

  drawSettingsIcon(container, path) {
    const svg = (tag, parent) => parent.appendChild(parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag))
    const icon = svg('svg', container)
    icon.setAttribute('viewBox', '0 0 20 20')
    icon.setAttribute('aria-hidden', 'true')
    svg('path', icon).setAttribute('d', path)
  },

  renderVersion(parent, el, button, win) {
    const head = el('div', null, parent, 'pmw-brand')
    const icon = el('img', null, head)
    icon.src = this.sidebar.rootURI + 'icon.svg'
    icon.alt = ''
    el('span', 'LitFinch', head)
    const version = el('span', PaperMind.version ? 'v' + PaperMind.version : '', head, 'pmw-version')
    const tools = el('div', null, head, 'pmw-actions')
    const autoLabel = el('label', null, tools, 'pmw-auto')
    const auto = el('input', null, autoLabel)
    auto.type = 'checkbox'
    auto.disabled = true
    el('span', '自动更新', autoLabel)
    const message = el('div', null, parent, 'pmw-update')
    message.setAttribute('role', 'status')
    const inspect = async manual => {
      if (check.disabled || !head.isConnected) return
      check.disabled = true
      install.hidden = true
      offer = null
      message.textContent = ''
      flag.textContent = '检查中…'
      flag.dataset.state = ''
      flag.title = ''
      try {
        const release = await PaperMind.latestRelease(win, manual)
        if (release.available) {
          offer = release
          install.textContent = '更新至 v' + release.version
          install.hidden = false
          flag.textContent = ''
        } else {
          if (release.order === 0) {
            flag.dataset.state = 'latest'
            flag.textContent = ''
            this.drawSettingsIcon(flag, 'M18 10a8 8 0 1 1-16 0a8 8 0 1 1 16 0M6.7 10l2.2 2.2 4.5-4.5')
            el('span', '最新', flag)
          } else flag.textContent = release.order < 0 ? '试用版' : '不兼容'
          flag.title = '最新稳定版 v' + release.version
          if (release.order > 0) message.textContent = '稳定版 v' + release.version + ' 与当前 Zotero 版本不兼容。'
          else if (manual && release.order < 0) message.textContent = '当前版本高于最新稳定版 v' + release.version
        }
      } catch {
        flag.textContent = '检查失败'
        flag.title = '请检查网络后重试'
      } finally { check.disabled = false }
    }
    let offer
    const check = button(tools, '', () => inspect(true))
    check.className = 'pmw-link pmw-recheck'
    this.drawSettingsIcon(check, 'M17 3v5h-5M17 8a7.2 7.2 0 1 0 0 4')
    check.title = '检查更新'
    check.setAttribute('aria-label', check.title)
    const flag = el('span', null, tools, 'pmw-release')
    flag.setAttribute('role', 'status')
    const install = button(tools, '', async () => {
      if (!offer || install.disabled) return
      check.disabled = install.disabled = true
      install.textContent = '更新中…'
      try {
        await PaperMind.installRelease(offer)
        version.textContent = 'v' + offer.version
        message.textContent = '已更新。重新打开设置即可查看新版本。'
      } catch { message.textContent = '更新未完成，请重新检查或查看更新日志。' }
      finally {
        offer = null
        install.hidden = true
        check.disabled = install.disabled = false
      }
    })
    install.hidden = true
    install.className = 'pmw-primary'
    button(tools, '更新日志', () => Zotero.launchURL(PaperMind.repository + '/releases')).className = 'pmw-link'
    const sync = async enabled => {
      auto.disabled = true
      try {
        const policy = await PaperMind.autoUpdates(enabled)
        auto.checked = policy.enabled
        auto.disabled = policy.locked
        autoLabel.title = policy.locked ? 'Zotero 未允许研雀自动更新' : '由 Zotero 自动安装研雀的兼容更新'
        if (policy.enabled) await inspect(false)
      } catch {
        if (typeof enabled === 'boolean') auto.checked = !enabled
        auto.indeterminate = true
        autoLabel.title = '无法读取自动更新设置，请在 Zotero 插件管理器中查看'
      }
    }
    auto.addEventListener('change', () => sync(auto.checked))
    void sync()
  },

  renderSettings(parent, win, el, button, refresh, state, session) {
    const settings = el('div', null, parent, 'pmw-settings')
    el('style', this.settingsStyles, settings)
    this.renderVersion(settings, el, button, win)
    const frame = el('div', null, settings, 'pmw-layout')
    const nav = el('nav', null, frame, 'pmw-sections')
    nav.setAttribute('aria-label', '研雀设置分区')
    const pages = el('div', null, frame, 'pmw-pages')
    const sections = new Map()
    const select = id => {
      state.settingsSection = id
      if (id === 'records' && !options.childElementCount) {
        void this.renderReadingData(options, el, button, session, win)
      }
      for (const [key, { link, panel }] of sections) {
        panel.hidden = key !== id
        if (key === id) link.setAttribute('aria-current', 'page')
        else link.removeAttribute('aria-current')
      }
    }
    const section = (id, label, path) => {
      const link = button(nav, '', () => select(id))
      this.drawSettingsIcon(link, path)
      el('span', label, link)
      const panel = el('section', null, pages, 'pmw-page pmw-' + id)
      panel.setAttribute('aria-label', label)
      sections.set(id, { link, panel })
      return panel
    }
    const model = section('models', '模型连接', 'M2 6h4m4 0h8M2 14h8m4 0h4M6 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M10 14a2 2 0 1 0 4 0a2 2 0 1 0 -4 0')
    PaperMind.ai?.render(win, model, el, button, refresh)
    this.renderToggles(section('selection', '划词与卡片', 'M4 3h12v14l-6-4-6 4zM8 7h4'), el)
    if (PaperMind.memory) {
      const agent = section('personal', 'Personal Agent', 'M8 7l3-3a3.6 3.6 0 0 1 5 5l-3 3M12 13l-3 3a3.6 3.6 0 0 1-5-5l3-3M7 13l6-6')
      PaperMind.memory.renderSettings(agent, el, button)
    }
    const data = section('records', '阅读数据', 'M2 4h6l2 2h8v10H2zM6 10h8')
    el('h3', '阅读数据', data)
    const options = el('div', null, data)
    const info = el('details', null, data)
    el('summary', '本地存储与 AI 数据范围', info)
    el('p', '卡片、对话、自测和汇报保存在本机 Zotero 配置目录。保存到 Zotero 笔记的内容遵循 Zotero 的同步设置。', info)
    el('p', '读摘要仅发送题名和摘要。精读、翻译和问答按需将当前页、选段或论文文字（可能包含全文）直接发送给所选服务。PDF 文件留在本机。', info)
    if (state.coverage) el('p', state.coverage, info, 'pmw-muted')
    const about = el('div', null, settings, 'pmw-about')
    const link = (parent, label, path, title) => {
      const url = PaperMind.repository + path
      const control = button(parent, label, () => Zotero.launchURL(url))
      control.className = 'pmw-link'
      control.title = title || url
    }
    link(about, 'GitHub', '')
    link(about, '使用文档', '#readme')
    const feedback = el('div', null, about, 'pmw-feedback')
    feedback.setAttribute('role', 'group')
    feedback.setAttribute('aria-label', '帮助改进 LitFinch')
    link(feedback, '功能建议', '/issues/new?template=feature.yml', '打开 GitHub 公开功能建议表单')
    link(feedback, '反馈问题', '/issues/new?template=bug.yml', '打开 GitHub 公开问题反馈表单')
    select(sections.has(state.settingsSection) ? state.settingsSection : 'models')
  },

  // Zotero's own Settings window: the same AI form and switches as the panel.
  renderPreferences(root) {
    const doc = root.ownerDocument, win = Zotero.getMainWindow(), state = {}
    const el = (tag, text, parent, cls) => {
      const node = doc.createElementNS('http://www.w3.org/1999/xhtml', tag)
      if (text != null) node.textContent = text
      if (cls) node.className = cls
      parent.appendChild(node); return node
    }
    const button = (parent, text, action, disabled = false) => {
      const node = el('button', text, parent); node.type = 'button'; node.disabled = disabled
      node.addEventListener('click', () => Promise.resolve().then(action).catch(error => { PaperMind.ai.status = error.message; draw() }))
      return node
    }
    const draw = () => {
      if (!root.isConnected) return
      root.replaceChildren()
      const box = el('div', null, root, 'pmw pmw-prefs')
      el('style', this.styles, box)
      this.renderSettings(box, win, el, button, draw, state)
    }
    draw()
  },

  render(body, item, editable) {
    const sidebar = this.sidebar, session = sidebar.sessionFor(item), doc = body.ownerDocument, win = doc.defaultView
    const prior = body.querySelector('.pmw-scroll'), scrollTop = prior?.scrollTop || 0
    const nearBottom = prior && prior.scrollHeight - prior.scrollTop - prior.clientHeight < 40
    const focused = doc.activeElement
    const focusName = body.contains(focused) ? focused.getAttribute('data-input') : null
    const selection = focusName ? [focused.selectionStart, focused.selectionEnd] : null
    body.replaceChildren()
    if (session) sidebar.views.set(body, { session, item, editable }); else sidebar.views.delete(body)
    const el = (tag, text, parent, cls) => {
      const node = doc.createElementNS('http://www.w3.org/1999/xhtml', tag)
      if (text != null) node.textContent = text
      if (cls) node.className = cls
      parent.appendChild(node); return node
    }
    const button = (parent, text, action, disabled = false) => {
      const node = el('button', text, parent); node.type = 'button'; node.disabled = disabled
      node.addEventListener('click', () => Promise.resolve().then(action).catch(error => {
        if (session) { session.error = error.message; sidebar.refresh(session) }
      })); return node
    }
    const root = el('div', null, body, 'pmw')
    root.setAttribute('aria-label', '研雀阅读台')
    el('style', this.styles, root)
    const head = el('header', null, root)
    const line = el('div', null, head, 'pmw-row')
    el('strong', '研雀 · 阅读台', line)
    const tools = el('div', null, line)
    if (PaperMind.memory) {
      const toggle = () => {
        body.litfinchSearch = body.litfinchSearch ? null : { query: '' }
        this.render(body, item, editable)
      }
      button(tools, body.litfinchSearch ? '返回阅读台' : '查记录', toggle)
      if (body.litfinchSearch) {
        button(tools, '关闭', () => sidebar.toggleWindow(win, false))
        PaperMind.memory.renderSearch(root, head, body.litfinchSearch, el, button)
        return
      }
    }
    // One entry for settings; its label says when AI still needs connecting.
    const connected = !PaperMind.ai || PaperMind.ai.config().mode === 'api'
    const redraw = () => session ? sidebar.refresh(session) : this.render(body, item, editable)
    const current = session ? this.state(session) : body
    button(tools, current.mode === 'settings' ? '返回' : connected ? '设置' : '连接 AI', () => {
      current.mode = current.mode === 'settings' ? 'read' : 'settings'
      redraw()
    }).className = connected ? '' : 'pmw-primary'
    button(tools, '关闭', () => sidebar.toggleWindow(win, false))
    if (!session) {
      if (current.mode === 'settings') this.renderSettings(el('main', null, root, 'pmw-scroll'), win, el, button, redraw, current)
      else el('p', '在 Zotero 中打开一篇 PDF，即可开始带读。', root)
      return
    }
    const w = this.state(session), active = PaperMindReaderContext.active(win, session.paper)
    el('div', session.paper.getField('title'), head, 'pmw-title')
    el('div', active?.page ? `本地 PDF · 第 ${active.page} / ${active.pdf?.numPages || '?'} 页` : '条目摘要 · 等待打开本地 PDF', head, 'pmw-muted')
    if (!w.loaded && !w.loading && !w.storageError) void this.load(session)
    const mode = name => { w.mode = name; sidebar.refresh(session) }
    const tabs = el('nav', null, head, 'pmw-tabs')
    tabs.setAttribute('aria-label', '阅读台分区')
    for (const [label, name] of [['阅读', 'read'], [`卡片 · ${w.cards.length}`, 'cards'], ['自测', 'quiz'], [`汇报 · ${w.board.length}`, 'board']]) {
      const tab = button(tabs, label, () => mode(name))
      if (w.mode === name) tab.setAttribute('aria-current', 'page')
    }
    const content = el('main', null, root, 'pmw-scroll')
    const busy = session.busy || !w.loaded
    const selectedSource = sidebar.sourceFor(session, win)
    const hint = w.mode === 'read' ? this.startHint(session, active, selectedSource) : null
    // Page link sits in the card head so the action row stays on one line.
    const sourceLink = (parent, source) => {
      const link = button(parent, `第 ${source.page || '?'} 页 ↗`, () => sidebar.openSource(source, session, win))
      link.className = 'pmw-link'; link.setAttribute('aria-label', `原文 · 第 ${source.page || '?'} 页`)
    }
    const resultHead = (parent, label, source, heading = false) => {
      const row = el('div', null, parent, 'pmw-card-head')
      el(heading ? 'h3' : 'div', label, row, heading ? null : 'pmw-muted')
      if (source) sourceLink(row, source)
    }
    // The partial answer shows only while its own request is running.
    const live = session.busy && w.streaming?.mode === w.mode ? w.streaming : null
    const interruptedCard = () => {
      if (w.interrupted?.mode !== w.mode) return
      const card = el('article', null, content, 'pmw-card')
      resultHead(card, '回答未完成 · 未保存', null)
      el('div', w.interrupted.text, card, 'pmw-text')
    }
    const streamCard = parent => {
      const card = el('article', null, parent, 'pmw-card')
      card.setAttribute('aria-busy', 'true')
      resultHead(card, live.prompt ? '研雀' : live.question, null, !live.prompt)
      if (live.text) sidebar.renderAnswer(el('div', null, card, 'pmw-text'), live.text)
      el('div', live.text ? '生成中…' : '正在等待回答…', card, 'pmw-muted')
    }
    const translationBlock = (parent, text) => {
      const box = el('div', null, parent, 'pmw-translation')
      el('div', '译文', box, 'pmw-muted')
      el('div', text, box, 'pmw-text')
    }
    const saved = result => w.cards.some(card => card.content === result.content
      && card.origin === (result.origin || 'AI 解读') && card.readingPage === result.readingPage && this.sameSource(card.source, result.source || null))
    // Every refresh rebuilds the DOM, so open menus are remembered by result.
    const toBoardMenu = (row, result) => {
      const menu = el('details', null, row, 'pmw-menu')
      menu.open = w.openMenu === result
      menu.addEventListener('toggle', () => { if (menu.open) w.openMenu = result; else if (w.openMenu === result) w.openMenu = null })
      el('summary', '送到汇报 ▾', menu)
      const list = el('div', null, menu)
      for (const section of this.boardSections) button(list, section, () => { w.openMenu = null; return this.toBoard(session, result, section) }, !w.loaded)
    }
    const startEdit = item => { w.editing = item; w.editDraft = item === 'new' ? '' : item.content; w.focusEdit = true; sidebar.refresh(session) }
    const editor = parent => {
      const box = el('div', null, parent, 'pmw-editor')
      const area = el('textarea', null, box); area.value = w.editDraft; area.maxLength = 20000
      area.rows = Math.min(14, Math.max(4, w.editDraft.split('\n').length + 1))
      area.placeholder = '写下关键证据、问题或自己的判断…'
      area.setAttribute('aria-label', '编辑内容'); area.dataset.input = 'edit'
      area.addEventListener('input', () => { w.editDraft = area.value })
      const cancel = () => { w.editing = null; w.editDraft = ''; sidebar.refresh(session) }
      area.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); void this.saveEdit(session, win) }
        else if (event.key === 'Escape') { event.preventDefault(); cancel() }
      })
      const row = el('div', null, box, 'pmw-actions')
      button(row, '保存', () => this.saveEdit(session, win), !w.loaded).className = 'pmw-primary'
      button(row, '取消', cancel)
      if (w.focusEdit) { w.focusEdit = false; win.setTimeout(() => area.isConnected && area.focus(), 0) }
    }
    const actions = (parent, result) => {
      if (result.coverage) el('div', result.coverage, parent, 'pmw-muted')
      const row = el('div', null, parent, 'pmw-actions')
      if (saved(result)) button(row, '✓ 已存卡片', () => {}, true)
      else button(row, '存为卡片', () => this.capture(session, result, win), !w.loaded)
      toBoardMenu(row, result)
      return row
    }
    const hasExercise = w.mode === 'quiz' && this.quizActive(w.quiz)
    if (w.mode === 'settings') {
      this.renderSettings(content, win, el, button, redraw, w, session)
      const SHOW_LEGACY_ACCOUNT = false
      if (SHOW_LEGACY_ACCOUNT && PaperMind.account) {
        const account = PaperMind.account.record()?.account
        el('h3', '研雀账号', content)
        el('p', account ? `已登录：${account.username}` : '使用 Zotero 账号连接网站与插件，本地卡片无需登录。', content)
        el('p', PaperMind.account.status, content, 'pmw-muted')
        if (PaperMind.account.pending || PaperMind.account.starting) button(content, '取消登录', () => PaperMind.account.cancel())
        else button(content, account ? '重新登录' : '使用 Zotero 账号继续', () => PaperMind.account.start(win))
        if (account) button(content, '退出账号', () => PaperMind.account.logout(win))
      }
      if (SHOW_LEGACY_ACCOUNT) button(content, '旧版专属链接设置', async () => { await PaperMind.promptSettings(win); sidebar.syncWindow(win) }, session.busy || Boolean(PaperMind.account?.record()) || Boolean(PaperMind.account?.pending))
      if (session.error || w.storageError) el('p', session.error || w.storageError, content, 'pmw-error')
      if (session.status) el('p', session.status, content, 'pmw-muted')
      content.scrollTop = w.shownMode === w.mode ? scrollTop : 0
      w.shownMode = w.mode
      return
    } else if (w.mode === 'board') {
      el('h3', '单篇汇报', content)
      for (const section of this.boardSections) {
        el('h4', section, content)
        const rows = w.board.filter(x => x.section === section)
        if (!rows.length) el('p', '从带读结果或卡片送入材料。', content, 'pmw-muted')
        for (const entry of rows) {
          const card = el('article', null, content, 'pmw-card')
          if (w.editing === entry) { editor(card); continue }
          el('div', entry.content, card, 'pmw-text')
          if (entry.translation) translationBlock(card, entry.translation)
          const row = el('div', null, card, 'pmw-actions')
          button(row, '编辑', () => startEdit(entry))
          if (entry.source) sourceLink(row, entry.source)
        }
      }
      button(content, '保存汇报到 Zotero 笔记', () => this.exportBoard(session, editable), !editable || !w.board.length).className = 'pmw-primary'
    } else if (w.mode === 'quiz') {
      const { topics } = this.quizMap(w.quiz)
      const progress = el('details', null, content, 'pmw-quiz-map')
      progress.open = Boolean(w.showQuizMap)
      progress.addEventListener('toggle', () => { if (progress.isConnected) w.showQuizMap = progress.open })
      el('summary', '本篇学习进度', progress)
      for (const topic of topics) {
        const row = el('div', null, progress, 'pmw-row')
        el('span', topic.name, row)
        el('span', topic.status, row, 'pmw-muted')
      }
      el('div', '隔题独立答对两次，标为复习通过。', progress, 'pmw-muted')
      if (!hasExercise && !live) {
        el('h3', '这篇论文想解决什么问题？', content)
        el('p', '先从一道小题开始。卡住时，随时可以让研雀讲解。', content, 'pmw-muted')
        button(content, '开始自测', () => this.run(session, 'quiz', win), busy).className = 'pmw-primary'
      }
      let current = w.quiz.length - 1
      while (current >= 0 && !['摸底', '新题', '复习'].includes(w.quiz[current].quizStep)) current--
      let history
      if (current > 1 || (!hasExercise && w.quiz.length)) {
        history = el('details', null, content)
        history.open = Boolean(w.showQuizHistory)
        history.addEventListener('toggle', () => { if (history.isConnected) w.showQuizHistory = history.open })
        el('summary', '之前的自测', history)
      }
      w.quiz.forEach((message, i) => {
        if (message.role !== 'assistant') return
        const parent = history && (!hasExercise || i < current) ? history : content
        const answer = this.quizAnswerText(w.quiz[i - 1], message)
        if (answer) el('div', answer, parent, 'pmw-card pmw-ask pmw-text')
        const box = el('article', null, parent, 'pmw-card')
        const title = message.quizTopic ? message.quizTopic + ' · ' + message.quizStep : '研雀'
        resultHead(box, title, null)
        sidebar.renderAnswer(el('div', null, box, 'pmw-text'), message.content)
        actions(box, message)
      })
      if (live) streamCard(content)
      else interruptedCard()
    } else if (w.mode === 'cards') {
      const cardHead = el('div', null, content, 'pmw-row')
      el('h3', `阅读卡片 · ${w.cards.length}`, cardHead)
      button(cardHead, '写卡片', () => startEdit('new'), !w.loaded || w.editing === 'new')
      if (w.editing === 'new') editor(el('article', null, content, 'pmw-card'))
      else if (!w.cards.length) el('p', '留下关键证据、问题和自己的判断。每张卡片保留原文出处。', content, 'pmw-muted')
      for (const card of w.cards) {
        const node = el('article', null, content, 'pmw-card')
        resultHead(node, card.origin, card.source)
        if (card.readingPage) el('div', `提问时停在第 ${card.readingPage} 页`, node, 'pmw-muted')
        if (w.editing === card) { editor(node); continue }
        el('div', card.content, node, 'pmw-text')
        if (card.translation) translationBlock(node, card.translation)
        else if (w.translating?.has(card)) el('div', '正在生成译文…', node, 'pmw-muted pmw-translation')
        const row = el('div', null, node, 'pmw-actions')
        button(row, '编辑', () => startEdit(card))
        if (!card.translation && !w.translating?.has(card) && !this.mostlyChinese(card.content)) button(row, '补译文', () => this.translateCard(session, card, true, win))
        button(row, card.noteID ? '✓ 已存为 Zotero 笔记' : '存为 Zotero 笔记', async () => {
          card.question = card.title || '阅读卡片'
          await sidebar.saveNote(session, card, editable)
          await this.persist(session)
        }, !editable || Boolean(card.noteID || card.saving))
        toBoardMenu(row, card)
      }
    } else {
      // One timeline: reading results and questions in the order they happened.
      if (hint) el('p', hint.text, content, 'pmw-start').setAttribute('aria-label', '阅读起步提示')
      else if (!session.messages.length && !live) el('p', '先抓整篇思路，或跟着当前页读。划选原文可精读或存卡片；有疑问在下方直接问。', content, 'pmw-muted')
      for (const message of session.messages) {
        if (message.role === 'user' && message.kind === 'read') continue
        const box = el('article', null, content, 'pmw-card' + (message.role === 'user' ? ' pmw-ask' : ''))
        const reading = message.role === 'assistant' && message.kind === 'read'
        // Answers carry no page link: the page the reader stood on is not where the answer's content lies.
        resultHead(box, message.role === 'user' ? '提问' : reading ? message.question : '研雀', null, reading)
        sidebar.renderAnswer(el('div', null, box, 'pmw-text'), message.display || message.content)
        if (message.role === 'assistant') actions(box, message)
      }
      if (live) {
        if (live.prompt) {
          const ask = el('article', null, content, 'pmw-card pmw-ask')
          resultHead(ask, '提问', null)
          sidebar.renderAnswer(el('div', null, ask, 'pmw-text'), live.prompt)
        }
        streamCard(content)
      } else interruptedCard()
    }
    const footer = el('footer', null, root)
    let input
    if (w.mode === 'quiz') {
      if (hasExercise) {
        const tools = el('div', null, footer, 'pmw-actions')
        const ask = action => this.run(session, action, win)
        for (const [label, action] of [['简单一点', 'quizEasier'], ['直接讲解', 'quizExplain'], ['难一点', 'quizHarder']]) {
          button(tools, label, () => ask(action), busy)
        }
        const last = w.quiz.at(-1)
        button(tools, last.quizStep === '答对' ? '下一题' : '换一道题', () => ask('quiz'), busy)
        input = el('textarea', null, footer)
        input.value = w.quizDraft; input.maxLength = 1800
        input.placeholder = '用自己的话回答，也可以说哪里没听懂…'
        input.setAttribute('aria-label', '自测回答'); input.dataset.input = 'quiz'
        input.addEventListener('input', () => { w.quizDraft = input.value })
        input.addEventListener('keydown', event => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); void ask('quizAnswer') }
        })
        const send = el('div', null, footer, 'pmw-row')
        button(send, '带入追问', () => {
          const appended = [session.draft, '关于自测：' + last.content.slice(0, 1200) + '\n我的疑问：'].filter(Boolean).join('\n')
          if (appended.length > 1800) {
            session.error = '阅读区有未发送的长草稿，请先处理后再带入追问。'
            sidebar.refresh(session)
            return
          }
          session.draft = appended
          mode('read')
        }, busy).className = 'pmw-link'
        if (!session.busy) button(send, '核对回答', () => ask('quizAnswer'), busy).className = 'pmw-primary'
      }
      if (session.busy) button(footer, '停止', () => sidebar.cancel(session))
      else if (!hasExercise && !session.error && !w.storageError) footer.hidden = true
    } else {
      const controls = el('div', null, footer, 'pmw-actions')
      for (const [label, action] of [['阅读路线', 'map'], ['读摘要', 'abstract'], ['读当前页', 'page']]) {
        const control = button(controls, label, () => this.run(session, action, win), busy)
        if (hint?.action === action) control.className = 'pmw-start-action'
      }
      if (selectedSource) {
        const selected = el('details', null, footer, 'pmw-source')
        selected.open = Boolean(w.sourceOpen)
        selected.addEventListener('toggle', () => { w.sourceOpen = selected.open })
        el('summary', `选段 · 第 ${selectedSource.page || '?'} 页 · ${selectedSource.text.slice(0, 35)}`, selected)
        el('blockquote', selectedSource.text, selected)
        button(selected, '存为卡片', () => this.capture(session, null, win), !w.loaded)
        button(selected, '清除选段', () => { sidebar.setSource(session, win, null); sidebar.refresh(session) })
      }
      input = el('textarea', null, footer)
      input.value = session.draft; input.maxLength = 1800; input.placeholder = '针对这篇，继续问…（可用系统听写口述）'
      input.disabled = !w.loaded
      input.setAttribute('aria-label', '继续追问'); input.dataset.input = 'chat'
      input.addEventListener('input', () => { session.draft = input.value })
      // Blur occurs before the adjacent Send button's click. Persist silently so
      // replacing the DOM here cannot swallow that click.
      input.addEventListener('change', () => { if (w.loaded) void this.persist(session, false) })
      input.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); void this.run(session, 'chat', win) }
      })
      const send = el('div', null, footer, 'pmw-row')
      el('span', w.loaded ? (w.storageError ? '保存异常' : '本机阅读记录') : '正在载入记录…', send, 'pmw-muted')
      const actionsRight = el('div', null, send, 'pmw-actions')
      if (session.busy) button(actionsRight, '停止', () => sidebar.cancel(session))
      button(actionsRight, session.busy ? '生成中…' : '发送', () => this.run(session, 'chat', win), busy).className = 'pmw-primary'
    }
    const error = session.error || w.storageError
    if (error || session.status) {
      const status = el('div', error || session.status, footer, error ? 'pmw-error' : 'pmw-muted')
      status.setAttribute('role', error ? 'alert' : 'status')
      if (w.storageError) button(status, '重试本地记录', () => w.loaded ? this.persist(session) : this.load(session))
    }
    // The timeline opens at its newest entry and follows a new request; a reader
    // who scrolled up to an earlier entry is not pulled back when it finishes.
    const switched = w.shownMode !== w.mode, started = Boolean(live) && !w.shownLive
    w.shownMode = w.mode; w.shownLive = Boolean(live)
    content.scrollTop = (w.mode === 'read' || w.mode === 'quiz') && (switched || started || nearBottom) || live && nearBottom
      ? content.scrollHeight : switched ? 0 : scrollTop
    if (focusName) { const target = root.querySelector(`[data-input="${focusName}"]`); if (target) { target.focus(); target.setSelectionRange(...selection) } }
    else if (w.focusAsk && w.mode === 'read') { w.focusAsk = false; input.focus() }
  },

  // Editing happens inside the card; a multi-paragraph card cannot fit a one-line prompt.
  async saveEdit(session, win = Zotero.getMainWindow()) {
    const w = this.state(session), item = w.editing, text = String(w.editDraft || '').trim()
    if (!item) return
    if (!text) { session.error = '内容为空，未保存。'; this.sidebar.refresh(session); return }
    w.editing = null; w.editDraft = ''; session.error = ''
    if (item === 'new') return this.capture(session, { content: text, question: '阅读笔记', origin: '个人笔记', source: this.sidebar.sourceFor(session, win) }, win)
    if (text !== item.content) { item.content = text; item.origin = '个人编辑'; item.noteID = null; delete item.translation }
    await this.persist(session)
  },

  // Keep the preferences palette inside the settings view and transparent to the host window.
  settingsStyles: `
  .pmw.pmw-prefs,.pmw-settings,.pmw-scroll:has(>.pmw-settings){color:var(--pm-fg);background:transparent;color-scheme:light dark;
    --pm-bg:transparent;--pm-fg:light-dark(#2c3330,#dce4df);--pm-sub:light-dark(#646e69,#9aa6a0);
    --pm-ink:light-dark(#1c2320,#eef3f0);--pm-line:light-dark(#1c24201a,#ebf3ee1f);
    --pm-control:light-dark(#1c242026,#ebf3ee2e);--pm-field-line:light-dark(#1c24202e,#ebf3ee33);
    --pm-hover:light-dark(#1c24200d,#ffffff12);--pm-soft:light-dark(#1c24200a,#ffffff0d);
    --pm-field:light-dark(#ffffff,#ffffff10);--pm-raised:light-dark(#ffffff,#ffffff18);
    --pm-shadow-color:light-dark(#141c1810,#00000047);
    --pm-accent:light-dark(#2f5d4b,#86be9f);--pm-mark:light-dark(#2f5d4b,#86be9f);
    --pm-tint:light-dark(#2f5d4b0f,#86be9f1c);--pm-tint-line:light-dark(#2f5d4b57,#86be9f61);
    --pm-start:light-dark(#2f5d4b14,#86be9f24);--pm-link:light-dark(#2f5d4b,#95c9ab);
    --pm-primary:light-dark(#2f5d4b,#4a7c64);--pm-primary-hover:light-dark(#254c3d,#568c72)}
  .pmw.pmw-prefs{display:block;height:auto;overflow:visible;max-width:780px}
  .pmw .pmw-settings :is(input,select,textarea):focus{border-color:var(--pm-accent);box-shadow:0 0 0 2.5px light-dark(#2f5d4b29,#86be9f38)}
  .pmw-settings{container-type:inline-size;min-width:0;font:13px/1.55 system-ui}
  .pmw-settings [hidden]{display:none!important}.pmw-settings .pmw-muted{opacity:1;color:var(--pm-sub)}
  .pmw-settings button{margin:0;line-height:1.45;min-height:29px;border-radius:7px}
  .pmw .pmw-brand button:not(.pmw-primary):not(.pmw-link),.pmw .pmw-pages button:not(.pmw-primary):not(.pmw-link):not(.pmw-forget):not(.pmw-access-switch){background:var(--pm-field);border-color:var(--pm-control);box-shadow:0 1px 2px var(--pm-shadow-color)}
  .pmw .pmw-brand button:not(.pmw-primary):not(.pmw-link):not(:disabled):hover,.pmw .pmw-pages button:not(.pmw-primary):not(.pmw-link):not(.pmw-forget):not(.pmw-access-switch):not(:disabled):hover{background:var(--pm-raised);border-color:var(--pm-field-line)}
  .pmw .pmw-settings .pmw-primary{box-shadow:0 1px 2px var(--pm-shadow-color)}
  .pmw-brand{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0;padding:2px 0 16px;color:var(--pm-ink)}
  .pmw-brand img{width:30px;height:30px;border-radius:7px;margin-right:2px}
  .pmw-brand>span{font-size:13px;color:var(--pm-sub)}
  .pmw-brand .pmw-version{font:11.5px/1.4 system-ui;color:var(--pm-sub);background:var(--pm-hover);padding:2px 8px;border-radius:99px;margin-left:2px;font-variant-numeric:tabular-nums}
  .pmw-brand .pmw-actions{margin-left:auto;gap:10px}
  .pmw .pmw-brand .pmw-auto,.pmw .pmw-records label{display:flex;align-items:center;gap:6px;font-size:13px;margin:0;cursor:pointer}
  .pmw .pmw-brand .pmw-auto{font-size:12px;color:var(--pm-sub);white-space:nowrap}
  .pmw .pmw-settings input[type=checkbox]{margin:0;padding:0;accent-color:var(--pm-primary);cursor:pointer}
  .pmw-release{font-size:11.5px;color:var(--pm-sub);background:var(--pm-hover);padding:2px 8px;border-radius:99px;white-space:nowrap}.pmw-release:empty{display:none}
  .pmw .pmw-recheck{display:inline-flex;align-items:center;justify-content:center;width:29px;padding:0}
  .pmw-release[data-state=latest]{display:inline-flex;align-items:center;gap:5px;color:light-dark(#168044,#65d990);background:transparent;padding:0;font-size:12px}
  .pmw-brand .pmw-release svg{width:14px;height:14px}
  .pmw-update:not(:empty){font-size:12px;color:var(--pm-sub);margin:-8px 0 12px;text-align:right}
  .pmw-layout{display:grid;grid-template-columns:168px minmax(0,1fr);padding:20px 0 22px;border-block:1px solid var(--pm-line)}
  .pmw-sections{display:flex;flex-direction:column;gap:4px;padding-right:16px}
  .pmw .pmw-sections button{position:relative;display:flex;align-items:center;gap:9px;text-align:left;padding:8px 10px 8px 13px;border:1px solid transparent;border-radius:8px;background:transparent;box-shadow:none;color:var(--pm-sub)}
  .pmw .pmw-sections button:not([aria-current=page]):hover{background:var(--pm-hover);border-color:transparent;color:var(--pm-ink)}
  .pmw-sections svg,.pmw-brand svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
  .pmw-sections svg{opacity:.85}
  .pmw .pmw-sections button[aria-current=page]{background:var(--pm-raised);border-color:var(--pm-line);box-shadow:0 1px 2px var(--pm-shadow-color);color:var(--pm-ink);font-weight:600}
  .pmw .pmw-sections button[aria-current=page]::before{content:'';position:absolute;left:4px;top:8px;bottom:8px;width:3px;border-radius:99px;background:var(--pm-accent)}
  .pmw-sections button[aria-current=page] svg{stroke:var(--pm-accent);opacity:1}
  .pmw-pages{min-width:0;border-left:1px solid var(--pm-line);padding:2px 0 4px 28px;min-height:250px}
  .pmw .pmw-page h3{margin:0;font-size:15.5px;font-weight:600;color:var(--pm-ink);letter-spacing:.1px}
  .pmw .pmw-page .pmw-intro,.pmw .pmw-history-access>.pmw-row+p{margin:4px 0 18px;font-size:12.5px;color:var(--pm-sub)}
  .pmw-page details{border-top:1px solid var(--pm-line);padding-top:12px;margin-top:16px}
  .pmw-page summary{color:var(--pm-sub);font-size:12.5px}.pmw-page summary:hover{color:var(--pm-ink)}.pmw-settings label{font-size:13px}
  .pmw-page label.pmw-check,.pmw-page .pmw-setting-row{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:13px 0;margin:0;border-bottom:1px solid var(--pm-line)}
  .pmw-page .pmw-check input{order:1;width:15px;height:15px}.pmw-page .pmw-check span{flex:1}
  .pmw .pmw-setting-row select{max-width:100%;min-width:172px;margin:0}.pmw-session{display:flex;align-items:center;gap:7px;color:var(--pm-sub)}
  .pmw-session::before{content:'';width:7px;height:7px;border-radius:50%;background:light-dark(#a4aea9,#6d7872)}
  .pmw-session[data-state=ok]::before{background:var(--pm-accent);box-shadow:0 0 0 2px var(--pm-tint)}.pmw-session:is([data-state=error],[data-state=offline])::before{background:light-dark(#b55449,#e5938a)}
  .pmw .pmw-paper-select select{width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis}
  .pmw-paper-select strong{display:block;font-size:13px;color:var(--pm-ink);overflow-wrap:anywhere}
  .pmw-paper-select{margin-top:14px}
  .pmw-records h4{color:var(--pm-ink);font-size:13.5px;font-weight:600;margin:18px 0 8px}
  .pmw-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .pmw .pmw-choices label{background:var(--pm-soft);padding:9px 11px;border:1px solid var(--pm-line);border-radius:8px}
  .pmw .pmw-choices label:has(:checked){background:light-dark(#f6faf7,#86be9f1c);border-color:var(--pm-tint-line);box-shadow:0 1px 2px var(--pm-shadow-color)}
  .pmw .pmw-records label:has(:disabled){color:var(--pm-sub);opacity:.65;cursor:default}
  .pmw-count{margin-left:auto;color:var(--pm-sub);font-size:12px;font-variant-numeric:tabular-nums}
  .pmw-extras{display:flex;gap:18px;margin:12px 0 14px;flex-wrap:wrap}
  .pmw-records .pmw-actions{gap:8px}.pmw-backup{margin-top:20px;padding-top:2px;border-top:1px solid var(--pm-line)}
  .pmw .pmw-backup p{margin:4px 0 12px}.pmw-records [role=status]:not(:empty){margin-top:8px}
  @container (max-width:290px){.pmw .pmw-choices label{font-size:12px;padding:7px 8px;gap:4px}}
  .pmw-about,.pmw-feedback{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.pmw-about{padding:12px 0 2px}.pmw-feedback{margin-left:auto}
  .pmw .pmw-about .pmw-link,.pmw .pmw-brand .pmw-link{color:var(--pm-sub)}.pmw .pmw-about .pmw-link:hover,.pmw .pmw-brand .pmw-link:hover{color:var(--pm-ink);background:transparent}
  .pmw .pmw-models label{margin-top:0;color:var(--pm-fg)}.pmw .pmw-models label>input,.pmw .pmw-models label>select{min-width:0;max-width:100%;height:34px;padding:4px 10px;border-radius:8px}
  .pmw .pmw-models button.pmw-forget{display:block;margin:-6px 0 10px auto;border:0;background:transparent;box-shadow:none;font-size:12px;min-height:22px;padding:0;color:light-dark(#9f463d,#e79d94)}
  .pmw .pmw-models button.pmw-forget:hover{background:transparent;text-decoration:underline}
  .pmw .pmw-models .pmw-picker{margin:10px 0 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}.pmw-picker span{margin-left:0}
  .pmw-models .pmw-actions{margin-top:16px;gap:8px}.pmw-models p:last-child{margin:8px 0 0}
  @container (min-width:600px){
    .pmw .pmw-models label{display:grid;grid-template-columns:116px minmax(0,1fr);align-items:center;gap:12px;margin:0 0 11px}
    .pmw .pmw-models label>input,.pmw .pmw-models label>select{grid-column:2;margin:0!important}
    .pmw .pmw-models .pmw-picker,.pmw-models .pmw-actions,.pmw-models p:last-child,.pmw .pmw-models label+p{margin-left:128px}
  }
  @container (max-width:599px){
    .pmw-layout{display:block;padding:12px 0 8px}
    .pmw-sections{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;padding:4px;margin-bottom:14px;background:var(--pm-hover);border-radius:10px}
    .pmw .pmw-sections button{justify-content:center;gap:6px;font-size:12px;padding:7px 4px;border-radius:7px}
    .pmw .pmw-sections button[aria-current=page]::before{display:none}
    .pmw-sections svg{width:14px;height:14px}
    .pmw-pages{border:0;padding:4px 0 6px;min-height:0}.pmw-brand{padding-bottom:12px;gap:6px}.pmw-brand img{width:26px;height:26px}
    .pmw-brand>span:not(.pmw-version){display:none}.pmw-brand .pmw-actions{gap:6px}
    .pmw-brand button,.pmw .pmw-about button{font-size:12px}.pmw-about,.pmw-feedback{gap:8px}.pmw .pmw-page h3{font-size:14.5px}
    .pmw .pmw-models label{margin-top:8px}.pmw-page .pmw-setting-row{padding:10px 0}
  }
  @container (max-width:315px){.pmw-sections svg{display:none}.pmw-brand .pmw-actions{margin:0;width:100%;justify-content:space-between}.pmw-page .pmw-setting-row select{min-width:0}}
  .pmw .pmw-history-access .pmw-access-switch{min-height:21px}
  .pmw button.pmw-access-switch{width:36px;height:21px;flex:none;padding:2px;border:0;border-radius:12px;background:var(--pm-control);box-shadow:none}.pmw button.pmw-access-switch[aria-checked=true]{background:var(--pm-primary)}
  .pmw-access-switch::before{content:'';display:block;width:17px;height:17px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.22);transition:transform .16s ease}.pmw-access-switch[aria-checked=true]::before{transform:translateX(15px)}
  `,

  styles: `
  .pmw{color-scheme:light dark;--pm-bg:light-dark(#fffefa,#242a26);--pm-fg:light-dark(#273d30,#e5eee7);--pm-line:#89988844;--pm-control:#89988855;--pm-field-line:#89988877;--pm-hover:#78968118;--pm-soft:#78968112;--pm-field:light-dark(#fff,#1f2521);--pm-raised:light-dark(#fff,#2c332e);--pm-accent:light-dark(#365d4b,#8fbf9f);--pm-mark:#6b8b73;--pm-start:light-dark(#e3eee4,#3a5443);--pm-link:light-dark(#3f6e55,#9cc7ab);--pm-primary:light-dark(#365d4b,#4a7559);--pm-primary-hover:light-dark(#2b4c3d,#55836a)}
  .pmw{background:var(--pm-bg);color:var(--pm-fg);font:14px/1.65 system-ui;display:flex;flex:1;flex-direction:column;box-sizing:border-box;width:100%;max-width:100%;min-width:0;height:100%;min-height:0;overflow:hidden}
  .pmw *{box-sizing:border-box}.pmw header,.pmw footer{flex:none;padding:12px 15px;border-bottom:1px solid var(--pm-line)}.pmw footer{border-top:1px solid var(--pm-line);border-bottom:0;max-height:45%;overflow:auto}
  .pmw button,.pmw summary{font:inherit;font-size:13px;cursor:pointer}.pmw button{border:1px solid var(--pm-control);background:transparent;color:inherit;border-radius:7px;padding:4px 10px;margin:2px}.pmw button:disabled{opacity:.5;cursor:default}
  .pmw button:not(:disabled):hover,.pmw-menu summary:hover{background:var(--pm-hover)}
  .pmw .pmw-primary{background:var(--pm-primary);border-color:transparent;color:#fff;font-weight:600}.pmw .pmw-primary:not(:disabled):hover{background:var(--pm-primary-hover)}
  .pmw .pmw-link{border-color:transparent;padding:2px 4px;color:var(--pm-link);white-space:nowrap}
  .pmw-tabs{display:flex;gap:2px;margin:10px -6px -12px}.pmw .pmw-tabs button{border:0;border-bottom:2px solid transparent;border-radius:0;margin:0;padding:6px 8px 7px;opacity:.68}.pmw .pmw-tabs button[aria-current=page]{opacity:1;font-weight:600;border-bottom-color:var(--pm-accent)}.pmw .pmw-tabs button:hover{background:transparent;opacity:1}
  .pmw h3{font-size:15px;margin:12px 0 8px}.pmw h4{font-size:14px;margin:16px 0 6px}.pmw p{margin:10px 0}.pmw-row{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
  .pmw-title{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:7px}.pmw-muted{font-size:12px;opacity:.72}.pmw-scroll{flex:1;min-height:0;overflow:auto;padding:12px 15px}.pmw-actions{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
  .pmw .pmw-start{border-left:3px solid var(--pm-mark);padding-left:10px;margin:0 0 12px}.pmw .pmw-start-action{background:var(--pm-start);border-color:var(--pm-mark);font-weight:600}
  .pmw-quiz-map{margin:0 0 10px;padding:8px 10px;border-radius:8px;background:var(--pm-soft);font-size:13px}
  .pmw-quiz-map summary{font-weight:600;color:var(--pm-accent)}.pmw-quiz-map .pmw-row{margin:5px 0}
  .pmw-card{border:1px solid var(--pm-line);border-radius:9px;padding:12px;margin:10px 0}.pmw-ask{background:var(--pm-soft);border-color:transparent}.pmw-card-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:4px}.pmw .pmw-card-head h3{margin:0}.pmw-card .pmw-actions{margin-top:8px}.pmw .pmw-end{margin-left:auto}
  .pmw-text{white-space:pre-wrap;overflow-wrap:anywhere}.pmw .pmw-text p{margin:0 0 8px}.pmw .pmw-text p:last-child{margin-bottom:0}.pmw .pmw-text ul,.pmw .pmw-text ol{margin:0 0 8px;padding-left:20px}
  .pmw .pmw-editor textarea{height:auto;margin-top:4px;resize:vertical}.pmw-editor .pmw-actions{justify-content:flex-end}
  .pmw label{display:block;font-size:12px;margin-top:10px}.pmw input,.pmw select{font:inherit;font-size:13px;color:inherit;background:var(--pm-field);border:1px solid var(--pm-field-line);border-radius:7px;padding:6px 8px}.pmw input:focus,.pmw select:focus,.pmw textarea:focus{outline:none;border-color:var(--pm-mark);box-shadow:0 0 0 2px #6b8b7326}.pmw select:disabled{opacity:.6}.pmw .pmw-check{display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer}.pmw .pmw-check input{margin:0;padding:0;accent-color:var(--pm-primary)}.pmw .pmw-translation{margin-top:8px;padding-top:8px;border-top:1px dashed var(--pm-control)}.pmw textarea{font:inherit;width:100%;height:66px;resize:vertical;padding:8px;background:transparent;color:inherit;border:1px solid var(--pm-field-line);border-radius:8px;margin-top:8px}
  .pmw-menu{position:relative;margin:2px}.pmw-menu summary{list-style:none;border:1px solid var(--pm-control);border-radius:7px;padding:4px 10px}.pmw-menu summary::-webkit-details-marker{display:none}
  .pmw-menu[open]>div{position:absolute;z-index:3;top:calc(100% + 4px);left:0;display:flex;flex-direction:column;min-width:120px;padding:4px;background:var(--pm-raised);border:1px solid var(--pm-control);border-radius:8px;box-shadow:0 6px 18px #0002}.pmw .pmw-menu div button{border-color:transparent;text-align:left;margin:0}
  .pmw-source{margin-top:8px;font-size:13px}.pmw-source summary{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pmw blockquote{max-height:100px;overflow:auto;margin:6px;white-space:pre-wrap}.pmw-error{color:light-dark(#a4362e,#ffa79e);font-size:13px;white-space:pre-wrap}
  `,
}
