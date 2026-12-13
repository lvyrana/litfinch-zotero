<div align="center">

<img src="icon.svg" alt="LitFinch for Zotero" width="76" height="76">

# LitFinch for Zotero (研雀)

<p><a href="README.md">中文</a> · <b>English</b></p>

**Deep-read papers beside your PDF in Zotero: full-paper guided reading, selection deep-read and margin translation notes, bilingual cards, self-quizzes, and single-paper briefs.**
All reading records stay local; AI connects directly to your personal API or local model.

> **UI Language Note:** The plugin interface and default AI prompts are currently in Simplified Chinese (designed for Chinese-speaking researchers reading English and Chinese papers).

<p>
  <a href="https://github.com/lvyrana/litfinch-zotero/releases/latest"><img src="https://img.shields.io/badge/version-0.10.4-1E3A5F?style=flat-square" alt="Version 0.10.4"></a>
  <img src="https://img.shields.io/badge/Zotero-7%E2%80%9310-2F6652?style=flat-square" alt="Zotero 7-10">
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
| **Cards & Self-Quiz** | Hard to retain key evidence and jump back to the exact page | Dedicated editable card tab with `Page N ↗` jump links; comprehension quiz checked strictly against the paper |
| **Single-Paper Brief** | Scrambling to assemble notes before lab meetings or reviews | Organize takeaways into Background / Methods / Findings / Limitations & Insights and export to a Zotero child note |

---

## Installation

### Option 1: Install from GitHub Releases

1. Download the latest `papermind-connector.xpi` from [GitHub Releases](https://github.com/lvyrana/litfinch-zotero/releases/latest).
2. In Zotero, open **Tools → Plugins → gear icon → Install Plugin From File…**, then select the downloaded `.xpi`.
3. Open any item with a PDF and click **研雀** (LitFinch) in the toolbar (or right-click an item and choose **用研雀精读** to open the reading workspace).

From version 0.10.1, Zotero checks GitHub Releases for updates using `updates.json` with SHA-256 verification. If you are running 0.10.0 or earlier, install the current XPI over your existing copy to switch to this update feed.

### Option 2: Zotero Chinese Community Add-ons Market

If you use the Zotero Chinese Community Add-ons Market, search for **`LitFinch`** or **`研雀`** (`lvyrana@litfinch-zotero`) to install and update directly.

> Upgrading keeps your existing plugin ID and local reading records automatically. To back up manually, copy the `papermind-reading/` folder inside your Zotero profile directory.

---

## Connect AI

Open **Settings** in the LitFinch reading pane, or go to **Zotero → Settings → 研雀 (LitFinch)**:

| Connection Mode | Best For | Credentials & Billing | Setup Notes |
|---|---|---|---|
| **Personal API** (OpenAI-compatible) | Any OpenAI-compatible API endpoint or proxy key | Stored in Zotero's local Login Manager (never written to plain prefs) | Enter your HTTPS Base URL (including `/v1`) and API key, click **Fetch Available Models**, and optionally pick separate models for reading and translation |
| **Local Model** (Ollama, LM Studio, etc.) | Offline or private local setups | Runs completely on your machine | Enter an HTTP loopback URL (`localhost`, `127.0.0.1`, or `[::1]`); remote endpoints strictly require HTTPS |

**Gemini** — On Google's official OpenAI-compatible endpoint, both model pickers flag known restrictions for new users. The connection check only fetches the list. Unmarked entries may still require access. If Google rejects `gemini-2.5-flash` for new users, try `gemini-3.5-flash-lite` and save the affected setting. Translation uses the reading model when its own field is blank.

---

## What changed in 0.10.4

Both Gemini model pickers flag known restrictions for new users. Typed names get the same warnings. The connection check recognizes Google model IDs with or without `models/`. Explicit new-user errors identify the setting to change.

## What changed in 0.10.3

- “用研雀精读” opens the local pane even with a saved server address. With `extensions.papermind.showWebEntry` enabled, use “导入到自建服务” to confirm the destination and paper. PDF upload is off by default.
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

---

<div align="center">

[Support](SUPPORT.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Third-Party Notices](THIRD_PARTY_NOTICES.md) · [中文文档](README.md)

License: **AGPL-3.0-only** — see [LICENSE](LICENSE).

</div>
