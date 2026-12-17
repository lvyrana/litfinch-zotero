// Copyright (C) 2026 lvyrana · SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { chmod, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

test('stdio negotiation, scoped tool contract, session rotation and safe errors', async t => {
  const profile = await mkdtemp(join(tmpdir(),'litfinch-mcp-'))
  t.after(() => rm(profile, {recursive:true,force:true}))
  const client = new Client({name:'litfinch-smoke',version:'1'})
  await client.connect(new StdioClientTransport({command:process.execPath, args:[fileURLToPath(new URL('./server.mjs',import.meta.url)), profile]}))
  t.after(() => client.close())
  const list = await client.listTools()
  assert.deepEqual(list.tools.map(t=>t.name).sort(), ['litfinch_read','litfinch_recent','litfinch_search'])
  assert.ok(list.tools.every(t=>t.annotations?.readOnlyHint && !t.annotations?.openWorldHint))
  const call = (name, args = {}) => client.callTool({name:'litfinch_'+name,arguments:args})
  assert.ok((await call('recent')).isError)
  const calls = []
  const server = createServer(async (req,res) => {
    const chunks = []
    for await (const part of req) chunks.push(part)
    calls.push({path:req.url,auth:req.headers.authorization,body:JSON.parse(Buffer.concat(chunks))})
    if (calls.length === 4) { res.writeHead(403); res.end('private error'); return }
    if (calls.length === 5) { res.writeHead(302,{location:'/elsewhere'}); res.end(); return }
    res.writeHead(200,{'content-type':'application/json'})
    res.end(JSON.stringify({items:[{title:'合成条目',paper:'SYNTH123'}],total:1,skipped:0,next:null}))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(() => server.close())
  const dir = join(profile,'litfinch-agent')
  await mkdir(dir)
  const grant = token => writeFile(join(dir,'session.json'),JSON.stringify({port:server.address().port,token}),{mode:0o600})
  await grant('a'.repeat(72))
  if (process.getuid) {
    await chmod(join(dir,'session.json'),0o644)
    assert.ok((await call('recent')).isError)
    assert.equal(calls.length,0)
    await chmod(join(dir,'session.json'),0o600)
  }
  assert.equal((await call('recent')).structuredContent.total,1)
  await grant('b'.repeat(72))
  const result = await call('search',{query:'随访 结局',kind:'chat'})
  assert.match(result.content[0].text,/合成条目/)
  assert.equal(calls[1].body.query,'随访 结局')
  assert.equal(calls[1].auth,'Bearer '+'b'.repeat(72))
  assert.equal(calls[1].path,'/litfinch/readings')
  assert.equal((await call('read',{paper:'SYNTH123'})).structuredContent.total,1)
  assert.ok((await call('read',{paper:'../other'})).isError)
  assert.ok((await call('search',{query:'  '})).isError)
  assert.equal(calls.length,3)
  const denied = await call('recent')
  assert.ok(denied.isError)
  assert.doesNotMatch(JSON.stringify(denied), /private error|Bearer|session\.json/)
  assert.ok((await call('recent')).isError)
  assert.equal(calls.length,5)
})
