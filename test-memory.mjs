// Copyright (C) 2026 lvyrana · SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { webcrypto, createHash } from 'node:crypto'
import vm from 'node:vm'

function fixture() {
  const files = new Map(), prefs = new Map(), modes = new Map()
  const paper = (key, libraryID = 1) => ({ key, libraryID, id: key, isRegularItem: () => true, getField: () => '研究 ' + key })
  const papers = [paper('PAPER001'), paper('PAPER002'), paper('PAPER003'), paper('GROUP001', 2), { ...paper('TRASH001'), deleted: true }]
  const attachment = { isAttachment: () => true, parentItemID: 'PAPER001', libraryID: 1, key: 'ATTA0001' }
  const win = { crypto: webcrypto, TextEncoder }
  const Zotero = {
    Profile: { dir: '/private/test' }, Prefs: { get: k => prefs.get(k), set: (k,v) => prefs.set(k,v) },
    Libraries: { userLibraryID: 1 }, Items: { getAll: async () => papers, getByLibraryAndKey: (_, key) => key === attachment.key ? attachment : papers.find(p => p.key === key) },
    getMainWindow: () => win, Server: { port: 23119, Endpoints: {} },
  }
  const IOUtils = { exists: async p => files.has(p) || p.endsWith('/papermind-reading'), getChildren: async () => [...files.keys()],
    readJSON: async p => JSON.parse(files.get(p)), stat: async () => ({ type: 'regular', lastModified: 100000 }),
    writeJSON: async (p,data) => { files.set(p, JSON.stringify(data)); modes.set(p,0o644) },
    setPermissions: async (p,mode) => modes.set(p,mode), makeDirectory: async () => {}, remove: async p => files.delete(p) }
  const PaperMind = { getUid: () => 'device', getBaseURL: () => '' }
  const ctx = vm.createContext({ Zotero, PaperMind, PathUtils: { join: (...xs) => xs.join('/') }, IOUtils })
  for (const f of ['workspace.js','memory.js']) vm.runInContext(readFileSync(new URL(f, import.meta.url), 'utf8'), ctx)
  const memory = ctx.PaperMindMemory
  memory.workspace = ctx.PaperMindWorkspace
  const add = (key, data, prefix = '', libraryID = 1) => {
    const name = createHash('sha256').update([prefix,'device',libraryID,key].join('|')).digest('hex')
    files.set('/private/test/papermind-reading/' + name + '.json', JSON.stringify({version:1,cards:[],messages:[],board:[],...data}))
  }
  const source = { text:'measured outcome', page: 8, attachmentKey:'ATTA0001', libraryID:1 }
  add('PAPER001',{cards:[{content:'随访与失访',origin:'个人笔记',source}], messages:[
    {role:'user', display:'随访 有多久',content:'随访 有多久\n所选原文：secret'},
    {role:'assistant',content:'随访半年。',readingPage:42}], draft:'secret',quiz:[{content:'secret'}],board:[{content:'secret'}]})
  add('PAPER001',{guide:{content:'secret'}},'https://papermindapp.com')
  add('PAPER002',{guide:{content:'随访十二个月'}},'https://papermindapp.com')
  add('PAPER003',{messages:[{role:'user',content:'secret'}]})
  add('GROUP001',{guide:{content:'secret'}},'',2)
  add('TRASH001',{guide:{content:'secret'}})
  return { memory, files, modes, Zotero, PaperMind, IOUtils, add, attachment }
}

test('personal readings, legacy guide, card provenance, paired Q&A and scoped pagination', async () => {
  const { memory, attachment } = fixture()
  const recent = await memory.query({op:'recent'})
  assert.equal(recent.total,2)
  const search = await memory.query({op:'search',query:'随访'})
  assert.equal(search.total,3)
  assert.doesNotMatch(JSON.stringify(search),/secret|42|GROUP001|TRASH001/)
  const one = await memory.query({op:'search',query:'随访 失访',limit:1})
  assert.equal(one.items[0].origin,'个人笔记')
  assert.equal(one.items[0].source.url,'zotero://open-pdf/library/items/ATTA0001?page=8')
  attachment.parentItemID = 'PAPER002'
  assert.equal((await memory.query({op:'search',query:'失访'})).items[0].source,undefined)
  const read = await memory.query({op:'read',paper:'PAPER001',limit:1,offset:1})
  assert.equal(read.items.length,1)
  assert.equal(read.total,2)
  assert.doesNotMatch(JSON.stringify(read),/secret|42/)
  assert.equal((await memory.query({op:'search',query:'secret'})).total,0)
  assert.equal((await memory.query({op:'search',query:'随访'},'cards')).total,1)
  assert.equal((await memory.query({op:'search',query:'随访'},'discussions')).total,2)
  await assert.rejects(memory.query({op:'read',paper:'../../etc'}))
  await assert.rejects(memory.query({op:'write'}))
  await assert.rejects(memory.query({op:'search',query:'   '}))
})
test('search shares local record selection, never creates directories and respects the configured site', async () => {
  const { memory, PaperMind, IOUtils, files, add } = fixture()
  const snapshot = [...files]
  IOUtils.makeDirectory = IOUtils.writeJSON = () => assert.fail('search must stay read-only')
  IOUtils.exists = async p => {
    assert.equal(p, '/private/test/papermind-reading')
    return true
  }
  const selected = await memory.records(memory.identity(), 'PAPER002')
  assert.equal(selected.length, 1)
  assert.equal(selected[0].path, await memory.workspace.existingRecordPath({ key: '|device|1|PAPER002' }, new Set(files.keys())))
  assert.deepEqual([...files], snapshot)
  PaperMind.getBaseURL = () => 'https://selfhost.example.test'
  assert.equal((await memory.records(memory.identity())).length, 0)
  add('PAPER002', { cards: [{ content: 'local only' }] }, PaperMind.getBaseURL())
  assert.equal((await memory.records(memory.identity())).length, 1)
  assert.equal((await memory.query({ op: 'search', query: '随访' })).total, 0)
  assert.equal((await memory.query({ op: 'search', query: 'local only' })).total, 1)
})

test('off until authorized, no browser clients, enforce scope and revoke in-flight replies', async () => {
  const { memory, Zotero, PaperMind, files, IOUtils } = fixture()
  await memory.start()
  assert.deepEqual(Object.keys(Zotero.Server.Endpoints),[])
  await memory.enable('cards')
  const Endpoint = Zotero.Server.Endpoints[memory.path]
  const endpoint = new Endpoint()
  const { token } = JSON.parse(files.get(memory.sessionPath()))
  const headers = {host:'127.0.0.1:23119',authorization:'Bearer '+token}
  const call = (h=headers) => endpoint.init({headers:h,data:{op:'search',query:'随访',scope:'all'}})
  assert.equal((await call({}))[0],403)
  assert.equal((await call({...headers,origin:'https://example.org'}))[0],403)
  assert.equal((await call({...headers,host:'example.org'}))[0],403)
  assert.equal(memory.active.lastQuery, undefined)
  assert.equal((await endpoint.init({ headers, data:{op:'invalid'} }))[0], 400)
  assert.equal(memory.active.lastQuery, 'error')
  assert.equal(JSON.parse((await call())[2]).total,1)
  assert.equal(memory.active.lastQuery, 'ok')
  PaperMind.getUid = () => 'another'
  assert.equal((await call())[0],403)
  PaperMind.getUid = () => 'device'
  const read = IOUtils.readJSON
  IOUtils.readJSON = async p => { await memory.disable(); return read(p) }
  assert.equal((await call())[0],403)
  assert.equal(files.has(memory.sessionPath()),false)
  assert.equal(Zotero.Server.Endpoints[memory.path],undefined)
  assert.equal((await call())[0],403)
  assert.equal((await memory.query({op:'recent'})).total,2)
})
test('restarting rotates capabilities and an old grant cannot follow a different user', async () => {
  const { memory, files, modes, PaperMind, Zotero } = fixture()
  await memory.enable('discussions')
  assert.equal(modes.get(memory.sessionPath()),0o600)
  const session = () => JSON.parse(files.get(memory.sessionPath()))
  const first = session().token
  await memory.shutdown()
  assert.equal(files.has(memory.sessionPath()),false)
  await memory.start()
  assert.equal(modes.get(memory.sessionPath()),0o600)
  assert.notEqual(session().token,first)
  assert.equal(memory.active.scope,'discussions')
  const endpoint = new Zotero.Server.Endpoints[memory.path]()
  const lookup = token => endpoint.init({headers:{host:'127.0.0.1:23119',authorization:'Bearer '+token},data:{op:'search',query:'随访'}})
  assert.equal((await lookup(first))[0],403)
  const rows = JSON.parse((await lookup(session().token))[2])
  assert.deepEqual(rows.items.map(x=>x.kind).sort(),['chat','guide'])
  memory.stop()
  PaperMind.getUid = () => 'another'
  await memory.start()
  assert.equal(memory.active,null)
  assert.equal((await memory.query({op:'recent'})).total,0)
})
test('refuse activation if the local token cannot be restricted to the current account', async () => {
  const { memory, files, IOUtils, Zotero } = fixture()
  IOUtils.setPermissions = async () => { throw new Error('permission denied') }
  await assert.rejects(memory.enable('cards'),/permission denied/)
  assert.equal(memory.active,null)
  assert.equal(files.has(memory.sessionPath()),false)
  assert.equal(Zotero.Server.Endpoints[memory.path],undefined)
})
test('bad records, unassociated text and symlinks never expand the authorized scope', async () => {
  const { memory, IOUtils, add } = fixture()
  add('PAPER003',{cards:'malformed'})
  const bad = await memory.query({op:'recent'})
  assert.equal(bad.skipped,1)
  assert.equal(bad.total,2)
  IOUtils.stat = async () => ({type:'symlink'})
  assert.equal((await memory.query({op:'recent'})).total,0)
})
