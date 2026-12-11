# 研雀 · LitFinch 0.10.1：纯 HTTP API 精简版与 GitHub 自动更新

本版聚焦安全与可维护性精简：移除本地外部进程调用和历史默认服务器地址，并将自动更新全面迁移到 GitHub Releases。

- **统一为纯 HTTP API 模式**：移除内置的 Codex CLI (`Subprocess`) 外部进程调用模块与相关设置项，插件不再在用户电脑上启动任何外部程序。支持任意 OpenAI 兼容 HTTPS 接口以及本机模型（`localhost` / `127.0.0.1` / `[::1]`）。
- **移除硬编码开发者服务器地址**：清空 `DEFAULT_BASE` 默认服务器地址，插件默认纯本地运行，不再默认指向 `papermindapp.com`；保留显式配置的自建服务兼容能力。
- **自动更新迁移至 GitHub Releases 并兼容 Zotero 10**：`manifest.json` 中的 `homepage_url` 改为 GitHub 仓库，`update_url` 改为指向 GitHub Releases 托管的 `updates.json`（含 SHA-256 校验），兼容上限更新为 `10.*`。
- **补全英文文档**：新增 [README.en.md](https://github.com/lvyrana/litfinch-zotero/blob/main/README.en.md)，与中文文档互相切换。
- **平滑升级**：沿用原有插件 ID 与本机阅读记录目录 `papermind-reading/`；此前使用个人 API 的配置自动保留，此前使用 Codex CLI 的用户请在设置中改用个人 API。

下载附件 `papermind-connector.xpi`，在 Zotero「工具 → 插件 → 齿轮 → 从文件安装插件」中安装。安装 0.10.1 及之后版本可自动接收来自 GitHub Releases 的更新。

## English Summary

- **Pure HTTP API only**: Removed the local Codex CLI (`Subprocess`) integration; the plugin no longer spawns external processes.
- **No default developer server**: Cleared the hardcoded `papermindapp.com` default base URL and homepage URL.
- **GitHub Releases auto-update & Zotero 10**: Migrated `update_url` to GitHub Releases (`updates.json` with SHA-256 hash) with `strict_max_version` set to `10.*`.
- **English documentation**: Added [README.en.md](https://github.com/lvyrana/litfinch-zotero/blob/main/README.en.md).

[安装与连接](https://github.com/lvyrana/litfinch-zotero#安装) · [English README](https://github.com/lvyrana/litfinch-zotero/blob/main/README.en.md) · [隐私说明](https://github.com/lvyrana/litfinch-zotero/blob/main/PRIVACY.md) · [历史版本](https://github.com/lvyrana/litfinch-zotero/releases)
