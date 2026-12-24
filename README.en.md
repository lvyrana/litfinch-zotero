<div align="center">

<img src="icon.svg" alt="LitFinch for Zotero" width="76" height="76">

# LitFinch for Zotero (研雀)

<p><a href="README.md">中文</a> · <b>English</b></p>

**Deep-read papers beside your PDF in Zotero: full-paper guided reading, selection deep-read and margin translation notes, bilingual cards, self-quizzes, and single-paper briefs.**
All reading records stay local; AI connects directly to your personal API or local model.

> **UI Language Note:** The plugin interface and default AI prompts are currently in Simplified Chinese (designed for Chinese-speaking researchers reading English and Chinese papers).

<p>
  <a href="https://github.com/lvyrana/litfinch-zotero/releases/latest"><img src="https://img.shields.io/badge/version-0.10.7-1E3A5F?style=flat-square" alt="Version 0.10.7"></a>
  <img src="https://img.shields.io/badge/Zotero-7%E2%80%9311-2F6652?style=flat-square" alt="Zotero 7-11">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-4A5568?style=flat-square" alt="AGPL-3.0-only"></a>
  <img src="https://img.shields.io/badge/data-local--first-2F6652?style=flat-square" alt="Local-First">
</p>

[Download XPI](https://github.com/lvyrana/litfinch-zotero/releases/latest) · [Install](#installation) · [Connect AI](#connect-ai) · [Release Notes](RELEASE_NOTES.md) · [Privacy](PRIVACY.md) · [Support](SUPPORT.md)

</div>

---

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/workspace-timeline-20261205.png" alt="LitFinch reading workspace timeline" width="360">
      <br><sub><b>Unified Timeline</b> · Abstract reading, page walkthroughs, and follow-up questions in one chronological thread</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/workspace-cards-20261205.png" alt="LitFinch bilingual reading cards" width="360">
      <br><sub><b>Bilingual Cards & Page Jump</b> · Saved excerpts with automatic translations, page links, and one-click Zotero note export</sub>
    </td>
  </tr>
</table>
<sub>Screenshots rendered from the real reading workspace UI using synthetic sample papers. See <a href="docs/screenshots/README.md">docs/screenshots/README.md</a>.</sub>
</div>

---

## Core Features

| Module | What It Solves | Highlights |
|---|---|---|
| **Full-Paper Guided Reading** | Missing the main thread or losing context when flipping pages | Abstract walkthrough, current-page breakdown, reading map, and follow-up Q&A live in a single timeline; journal-length papers are read in full |
| **Selection Deep-Read & Translation** | Popup translations disappear once closed; heavy highlights clutter the PDF | Concise deep-read explanations of terms and arguments; save translations as outer-margin sticky notes (no text highlighting) or bilingual cards |
| **Cards & Self-Quiz** | Hard to retain key evidence and jump back to the exact page | Dedicated editable card tab with `Page N ↗` jump links; adaptive self-quizzes grounded in the paper |
| **Single-Paper Brief** | Scrambling to assemble notes before lab meetings or reviews | Organize takeaways into Background / Methods / Findings / Limitations & Insights and export to a Zotero child note |

---

## Installation

### Option 1: Install from GitHub Releases

1. Download the latest `papermind-connector.xpi` from [GitHub Releases](https://github.com/lvyrana/litfinch-zotero/releases/latest).
2. In Zotero, open **Tools → Plugins → gear icon → Install Plugin From File…**, then select the downloaded `.xpi`.
3. Open any item with a PDF and click the LitFinch sprout icon in the toolbar (or right-click an item and choose **研雀 → 精读** to open the reading workspace).

From version 0.10.1, Zotero checks GitHub Releases for updates using `updates.json` with SHA-256 verification. If you are running 0.10.0 or earlier, install the current XPI over your existing copy to switch to this update feed.

### Option 2: Zotero Chinese Community Add-ons Market

If you use the Zotero Chinese Community Add-ons Market, search for **`LitFinch`** or **`研雀`** (`lvyrana@litfinch-zotero`) to install and update directly.

> Upgrading keeps your existing plugin ID and local reading records automatically. To back up manually, copy the `papermind-reading/` folder inside your Zotero profile directory.

---

## Self-quiz

Open **自测 → 开始自测**. Start with one diagnostic question. Request an easier question, a direct explanation, or more difficulty at any time. The progress panel tracks the research question, methods, findings and limits of the evidence. It distinguishes assisted answers from independent recall. Review is interleaved as you move between questions. Progress reflects model feedback and is only a study aid.

## Translate one item

Right-click one paper and choose **研雀 → 翻译标题** (title) or **研雀 → 翻译摘要** (abstract). Only the selected field goes to the configured translation model. No PDF is needed. The submenu is hidden for multiple selections. Translation runs in the background and saves silently to Zotero Extra as `titleTranslation` or `abstractTranslation`. The source fields stay intact. Existing translations open without another request. To translate a revised source, remove the corresponding translation line from Extra first. Group libraries require confirmation before translation.

## Settings

Open the reader with the sprout icon. The reader keeps its original ivory and green palette. Settings keep a transparent background to blend with the Zotero window and reading pane, using a raised neutral navigation card with a pine green accent line on desktop and a two-column menu in narrow sidebars. Zotero preferences and the reader share model, selection and card, Personal Agent, and reading data settings. In **阅读数据**, choose a personal library item in preferences or use the current paper in the reader. Export selected cards, discussions, quizzes or brief materials as Markdown or plain text with optional page references and card translations. Only a full JSON backup includes the unsent chat draft and can be restored. Backups are limited to 15 MB per paper. Oversized fields stop the operation with a warning. The MCP session indicator reflects real requests since access was enabled.

**自动更新** controls Zotero’s automatic installation of compatible updates for LitFinch. While enabled, settings show the stable release status with a six-hour cache. Click the circular arrow to check immediately. A green circled check and **最新** indicate a match with the latest stable version. When a compatible update is available or the check fails, click **在 Zotero 中更新** to open Zotero’s plugin manager. Choose **Check for Updates** in the gear menu. Manual checks also work with automatic updates off. **功能建议** in the footer opens the [feature request form](https://github.com/lvyrana/litfinch-zotero/issues/new?template=feature.yml). Bug reports use a separate link. Submitting a form on GitHub is voluntary and public.

## Finding past questions and reading notes

Choose **查记录** in the reader to browse recently saved records. Search titles, cards, guided readings and Q&A with short keywords separated by spaces. Open a match for context, select its library item or follow a verified PDF link. The date reflects the last save. Local search works with AI and MCP off.

A local Personal Agent can use MCP to read LitFinch records from the personal Zotero library. Run `npm ci --prefix mcp --omit=dev --ignore-scripts` with Node.js 22+ in the source directory. Configure a trusted personal agent on this computer to launch `node` with the absolute paths to `mcp/server.mjs` and the Zotero profile directory, in that order.

Keep Zotero open. In LitFinch settings, select **访问范围**, then enable **允许本地 Personal Agent 接入**. Access is read-only and off by default. The assistant can list papers with saved records, search entries and retrieve context. It may send results to a cloud AI service. Turn the switch off to stop future queries or change the scope.

## Connect AI

Open **Settings** in the LitFinch reading pane, or go to **Zotero → Settings → 研雀 (LitFinch)**:

| Connection Mode | Best For | Credentials & Billing | Setup Notes |
|---|---|---|---|
| **Personal API** (OpenAI-compatible) | Any OpenAI-compatible API endpoint or proxy key | Stored in Zotero's local Login Manager (never written to plain prefs) | Check the provider's HTTPS base URL, enter your key, click **Fetch Available Models**, select models and save. Leave translation blank to use the reading model |
| **Local Model** (Ollama, LM Studio, etc.) | Offline or private local setups | Runs completely on your machine | Enter an HTTP loopback URL (`localhost`, `127.0.0.1`, or `[::1]`); remote endpoints strictly require HTTPS |

**Provider presets** — In personal API or local model mode, select OpenAI, Google Gemini, DeepSeek, Alibaba Cloud Model Studio (Beijing or Singapore), or local Ollama to fill in the base URL. Match your Model Studio key to its region. For a workspace endpoint or proxy, choose Custom and enter the base URL without `/chat/completions` or `/models`. Selecting a provider neither connects nor saves. Changing the address clears the key field. Saved keys remain associated with their original addresses.

**Gemini** — On Google's official OpenAI-compatible endpoint, both model pickers flag known restrictions for new users. The connection check only fetches the list. Unmarked entries may still require access. If Google rejects `gemini-2.5-flash` for new users, try `gemini-3.5-flash-lite` and save the affected setting. Translation uses the reading model when its own field is blank.

---

## What changed in 0.10.7

Zotero’s plugin manager handles manual updates. Reading, local search and backup restoration now look up older records the same way. Saving writes to the current filename and keeps the old file intact. Existing self-hosted menu preferences are preserved.

## What changed in 0.10.6

LitFinch now supports Zotero 7–11. In Zotero 11, reading and translation follow the selection in each reader window. Cards and history stay with the paper. PDF page counts now refresh after loading, and stopping an answer no longer interrupts the display of an immediate retry.

Update in the same Zotero profile to keep existing settings, keys and local reading history. If Zotero 11 disabled the older plugin, install `papermind-connector.xpi` from the [latest release](https://github.com/lvyrana/litfinch-zotero/releases/latest) over it.

## What changed in 0.10.5

Guided self-quizzes, title and abstract translation, local search and selective note exports are available. Settings include provider presets, update controls and optional read-only MCP access.

## What changed in 0.10.4

Both Gemini model pickers flag known restrictions for new users. Typed names get the same warnings. The connection check recognizes Google model IDs with or without `models/`. Explicit new-user errors identify the setting to change.

## What changed in 0.10.3

- “研雀 → 精读” opens the local pane even with a saved server address. With `extensions.papermind.showWebEntry` enabled, use “导入到自建服务” to confirm the destination and paper. PDF upload is off by default.
- Each reply shows how much text was provided, including gaps and excerpts. An interrupted reply stays visible temporarily. The question remains available for retry.
- Cards keep links to selected passages and guided pages. A question without a selection records the reading position separately. Notes and briefs label the origin of each entry.
- Restoring a backup retains card titles and creation dates. Export both copies first if you edited the paper on two computers. Restore replaces this paper’s records and keeps a local copy of the prior state.

## Data & Privacy

| Destination | Scope |
|---|---|
| **Stored locally** | Original PDF files, API keys (Zotero Login Manager), and all reading cards, chats, quizzes, and briefs (`papermind-reading/` in your Zotero profile) |
| **Sent directly to your chosen AI endpoint** | Only the text required for the action you click (title + abstract for abstract reading; selected text for translation; paper text layer for guided reading and Q&A). No developer server sits in the middle and no external CLI subprocess is spawned |

You can export and restore per-paper reading backups (JSON, excluding credentials and PDFs) from the workspace settings. See [PRIVACY.md](PRIVACY.md) for full details.

---

## Development & Verification

```bash
npm ci --ignore-scripts
npm test
npm run test:browser
bash build.sh
node scripts/check-package.mjs papermind-connector.xpi
```

GitHub Actions automatically runs unit tests, Playwright browser checks, XPI packaging, and release publishing with SHA-256 update manifests.

## Acknowledgments

LitFinch adapts the diagnostic questions, guided practice and spaced review in Jane Street’s [socratic-tutor](https://github.com/janestreet/agent_skills/tree/master/socratic-tutor) for individual papers, with direct explanations on demand. See [Third-party notices](THIRD_PARTY_NOTICES.md) for the copyright notice and MIT license.

---

<div align="center">

[Support](SUPPORT.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Third-Party Notices](THIRD_PARTY_NOTICES.md) · [中文文档](README.md)

License: **AGPL-3.0-only** — see [LICENSE](LICENSE).

</div>
