// Copyright (C) 2026 lvyrana · SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO = 'lvyrana/litfinch-zotero'

export function buildUpdateManifest(sourceDir, xpiPath, repo = REPO) {
  const manifest = JSON.parse(readFileSync(resolve(sourceDir, 'manifest.json'), 'utf8'))
  const zotero = manifest.applications?.zotero || {}
  if (!zotero.id || !manifest.version) throw new Error('manifest.json is missing plugin id or version')
  const sha256 = createHash('sha256').update(readFileSync(xpiPath)).digest('hex')
  const tag = `v${manifest.version}`
  return {
    addons: {
      [zotero.id]: {
        updates: [
          {
            version: manifest.version,
            update_link: `https://github.com/${repo}/releases/download/${tag}/papermind-connector.xpi`,
            update_hash: `sha256:${sha256}`,
            applications: {
              zotero: {
                strict_min_version: zotero.strict_min_version,
                strict_max_version: zotero.strict_max_version,
              },
            },
          },
        ],
      },
    },
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const xpi = resolve(process.argv[2] || resolve(root, 'papermind-connector.xpi'))
  const output = resolve(process.argv[3] || resolve(root, 'updates.json'))
  const data = buildUpdateManifest(root, xpi)
  const json = JSON.stringify(data, null, 2) + '\n'
  writeFileSync(output, json)
  console.log(`Wrote ${output} for v${Object.values(data.addons)[0].updates[0].version}`)
}
