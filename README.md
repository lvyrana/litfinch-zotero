<div align="center">

<img src="icon.svg" alt="研雀 · LitFinch" width="76" height="76">

# 研雀 · LitFinch for Zotero

<p><b>中文</b> · <a href="README.en.md">English</a></p>

**在 Zotero 的 PDF 旁边精读论文：全文带读、划词精读与页边译文、双语卡片、自测与单篇汇报。**
阅读记录留在本机，AI 直连个人 API 或本机模型。

<p>
  <a href="https://github.com/lvyrana/litfinch-zotero/releases/latest"><img src="https://img.shields.io/badge/version-0.10.4-1E3A5F?style=flat-square" alt="Version 0.10.4"></a>
  <img src="https://img.shields.io/badge/Zotero-7%E2%80%9310-2F6652?style=flat-square" alt="Zotero 7-10">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-4A5568?style=flat-square" alt="AGPL-3.0-only"></a>
  <img src="https://img.shields.io/badge/data-local--first-2F6652?style=flat-square" alt="Local-First">
</p>

[下载安装包](https://github.com/lvyrana/litfinch-zotero/releases/latest) · [安装](#安装) · [连接 AI](#连接-ai) · [版本说明](RELEASE_NOTES.md) · [隐私说明](PRIVACY.md) · [English README](README.en.md)

</div>

---

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/workspace-timeline-20261205.png" alt="研雀阅读台时间线：摘要带读、追问与流式回答" width="360">
      <br><sub><b>时间线带读与追问</b> · 读摘要、读当前页与持续追问按时间沉淀</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/workspace-cards-20261205.png" alt="研雀阅读卡片：中英双语摘录、原文页码回跳与一键存 Zotero 笔记" width="360">
      <br><sub><b>双语卡片与页码回跳</b> · 划词摘录自动附译文，可一键存入 Zotero 笔记</sub>
    </td>
  </tr>
</table>
<sub>截图基于 v0.10.0 真实阅读台界面与合成示例论文渲染，来源见<a href="docs/screenshots/README.md">截图说明</a>。</sub>
</div>

---

## 核心能力

| 模块 | 解决的问题 | 关键特点 |
|---|---|---|
| **全文带读** | 读新论文抓不住重点，或翻页追问时模型丢失上下文 | 读摘要、读当前页、阅读路线与追问合为一条时间线，期刊论文通常对照全文回答 |
| **划词精读与翻译** | 普通翻译浮窗关掉即丢，正文画线又显得杂乱 | 精读 200—300 字讲透术语与论证；译文可存为页边便签（正文不画线）或双语卡片 |
| **卡片与自测** | 读完记不住，回找原文费时间 | 卡片独立成栏，支持编辑与「第 N 页 ↗」回跳原文；AI 出理解题并按原文核对 |
| **单篇汇报** | 组会或综述前重新翻笔记拼凑材料 | 按「背景 / 方法 / 发现 / 局限与启发」归类整理，一键存为 Zotero 子笔记 |

### 带读与追问

- **读摘要**：仅使用题名与条目摘要，交代研究问题、样本、做法与主要发现的具体数字。
- **读当前页**：说明本页在全文中的作用，逐块拆解变量、量表、样本量与统计方法。
- **阅读路线**：给出先读位置及每一处需要弄清的问题。
- **一条时间线**：带读结果与追问按时间排列，新回答不覆盖旧记录；回答边生成边显示，可随时停止，仅完整回答落盘。输入框支持 macOS 系统听写口述。

### 划词操作

在 Zotero PDF 阅读器中选中文字，浮窗下方出现四个操作：

- **精读这段**：约 200—300 字解释段落含义、关键术语与论证作用。
- **翻译**：译文直接显示在原文下方，不打开侧栏；支持复制与**存为批注**（在页面外侧页边放置便签并与段落首行对齐，正文不画线，后续可用 Zotero「从批注添加笔记」汇总）。若已安装其他翻译插件，可在设置中隐藏此按钮。
- **带入追问**：将选段带入阅读台输入框，光标自动聚焦，直接继续提问。
- **存为卡片**：保存原文与页码并自动附带中文译文，便于长期回看。

### 卡片、自测与汇报

- 阅读台分为「阅读 · 卡片 · 自测 · 汇报」四栏。卡片支持直接编辑，点右上角「第 N 页 ↗」跳回 PDF 原处。
- **自测**：围绕论文内容出理解题，按论文核对回答。
- **汇报**：从带读或卡片一键送入四类框架，卡片与汇报均可存为 Zotero 子笔记，跟随 Zotero 自身同步设置。

---

## 安装

### 方式一：通过 Zotero 中文社区插件市场安装（推荐）

已在 Zotero 中安装中文社区插件市场（Add-ons Market）时，打开插件市场搜索 **`研雀`** 或 **`LitFinch`**（条目 `lvyrana@litfinch-zotero`），直接安装并接收后续更新。

### 方式二：从 GitHub Releases 手动安装

1. 在 [Releases](https://github.com/lvyrana/litfinch-zotero/releases/latest) 下载最新 `papermind-connector.xpi`。
2. 打开 Zotero，进入 **工具 → 插件 → 右上角齿轮 → 从文件安装插件**，选择下载的 `.xpi` 文件。
3. 打开任意带 PDF 的文献，点击顶部工具栏「研雀」或右键文献选择「用研雀精读」即可打开阅读台。

> 0.10.1 起使用 GitHub 更新源。0.10.0 及更早版本如未收到更新，请从上方链接下载并直接覆盖安装，无需卸载。升级前可备份 Zotero 配置目录中的 `papermind-reading/`。

---

## 连接 AI

在阅读台点击「连接 AI / 设置」，或进入 **Zotero → 设置 → 研雀** 完成配置：

| 连接方式 | 适用人群 | 凭据与计费 | 配置要点 |
|---|---|---|---|
| **个人 API**（OpenAI 兼容） | 自备任意 OpenAI / Claude / 兼容中转或云厂商 Key | 密钥存 Zotero 本机登录凭据库，不写偏好设置 | 填接口地址（含 `/v1`）与密钥，点「获取可用模型」；可为精读和翻译分别指定模型（翻译留空则沿用精读模型） |
| **本机模型**（Ollama 等） | 注重全离线或内网环境 | 完全运行在本机 | 填写 `localhost`、`127.0.0.1` 或 `[::1]` 的 OpenAI 兼容地址；远程接口强制 HTTPS |

设置中另提供两项独立开关：**划词时显示「翻译」按钮**、**划词存卡片时自动附中文译文**。

**Gemini**　使用 Google 官方兼容地址 `https://generativelanguage.googleapis.com/v1beta/openai` 时，精读和翻译列表会标出已知的新用户限制。检查连接仅获取模型列表，未标注的模型也可能需要额外权限。如果 Google 提示新用户无法使用 `gemini-2.5-flash`，可将对应模型换成 `gemini-3.5-flash-lite` 并保存。翻译留空时沿用精读模型。

---

## 0.10.4 更新内容

Google 官方兼容接口的模型列表会标注已知的新用户限制。手填模型名也会提示。检查连接兼容带或不带 `models/` 的写法，生成被明确拒绝时会指出受影响的模型设置。

## 0.10.3 更新内容

- 「用研雀精读」只打开本地阅读台。启用自建入口（首选项 `extensions.papermind.showWebEntry`）后，可另选「导入到自建服务」，确认目标和题名。PDF 默认不勾选。
- 回答下方显示本次提供的文字范围。遇到无可读文字的页面、提取失败或节选会提示。回答中断时保留问题，未完成的片段仅供临时查看。
- 选段和当前页带读保留原文链接。无选段追问只记录提问时停留的页码。导出笔记和汇报逐项标明来源。
- 从单篇备份恢复时保留卡片标题和创建时间。两台电脑各有新记录时，先分别导出。恢复会替换该篇当前记录，并保留恢复前副本。

## 数据与隐私

| 数据去向 | 具体范围 |
|---|---|
| **本机保存** | PDF 原文件、API 密钥与登录凭据、所有卡片/带读/对话/自测/汇报（存放在 Zotero 配置目录 `papermind-reading/`） |
| **直发所选 AI 服务** | 仅在点击 AI 操作时发送当次所需文字（读摘要只发题名与摘要；划词翻译只发选段；带读与追问通常发送论文全文文字，研雀服务器不经手） |

在阅读台「设置」中可导出单篇完整阅读记录，换机后打开同一条目恢复；导出文件不含密钥、登录凭据或 PDF。详情见[隐私说明](PRIVACY.md)。

---

## 开发与测试

<details>
<summary>展开查看本地单元测试、浏览器回归与 XPI 打包校验命令</summary>

```bash
npm ci --ignore-scripts
npm test
npm run test:browser
bash build.sh
node scripts/check-package.mjs papermind-connector.xpi
```

浏览器回归锁定 Playwright `1.62.1`，可通过环境变量 `PAPERMIND_CHROMIUM_EXECUTABLE` 指定本机已安装的 Chrome/Chromium，或运行 `npx playwright install chromium`。GitHub Actions 自动运行单元测试、侧栏 / 阅读台 / AI 设置三组浏览器回归、构建与安装包校验。浏览器回归采用合成文献与模拟服务响应；真实 Zotero 安装与个人账号验收另行记录。

</details>

---

<div align="center">

[使用支持](SUPPORT.md) · [安全反馈](SECURITY.md) · [历史变更](CHANGELOG.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

许可协议：**AGPL-3.0-only**，详见 [LICENSE](LICENSE)。

</div>
