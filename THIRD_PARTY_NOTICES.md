# Third-party notices — LitFinch for Zotero 0.10.6

AI features communicate directly with the user-configured OpenAI-compatible HTTP
API endpoint (remote HTTPS or local loopback). API services are provided under
the user's own provider account and terms. No external CLI runtime or local
executable is invoked by the XPI.

The optional, separately installed local agent adapter uses the Model Context
Protocol TypeScript server SDK (Apache-2.0) and Zod (MIT). Its tests also use
the MCP client SDK. See `mcp/package-lock.json` and installed dependency
licenses. None of these dependencies is included in the XPI.

## Distributed XPI

The Connector XPI contains the project's JavaScript, manifest, SVG icon, Fluent
strings, this notice and the complete AGPL-3.0-only license. Copyright (C) 2026
lvyrana. See `LICENSE` for the full terms.

No third-party JavaScript library, font, native binary, npm dependency, Python
package, PDF, user reading record or credential is bundled in this XPI.

## Socratic Tutor — Jane Street

The self-quiz in LitFinch adapts the teaching approach of
[socratic-tutor](https://github.com/janestreet/agent_skills/tree/master/socratic-tutor)
for guided reading of a single paper.

The MIT License

Copyright (c) 2026 Jane Street Group, LLC <opensource-contacts@janestreet.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Host software and services

- Zotero and its embedded Firefox/Gecko and PDF.js components are provided by the
  user's Zotero installation. The Connector calls their APIs; it does not copy or
  redistribute their implementation. See https://www.zotero.org/support/licensing
  and https://github.com/zotero/zotero for Zotero's own notices.
- Node.js, Python, zip and unzip are build/verification tools, not XPI members.
  Playwright and its browser are used only for development tests.
- The configured LitFinch server and model providers are remote services. Their
  dependencies and service terms are not included in, or licensed by, this XPI.
- An explicitly confirmed self-hosted import can upload a selected PDF to the
  configured LitFinch deployment's private Vercel Blob store using a temporary
  signed URL. No Vercel SDK is bundled in the Connector; it uses host fetch.

## Scope of this inventory

The same JavaScript-only XPI is built for supported Zotero installations; it has
no OS-specific payload. Native acceptance currently covers macOS with Zotero
10.0.6. Windows and Linux have not been tested natively for this release.

`node scripts/check-package.mjs` verifies the exact archive member allowlist and
compares every member with the build source, including the full license. It
rejects unexpected files and source mismatches. Re-review this inventory whenever
the bundled payload changes.
