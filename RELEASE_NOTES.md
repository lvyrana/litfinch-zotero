# 研雀 · LitFinch 0.10.2：无缝保留旧版侧栏记录并修复空地址凭据查询

本版修复了 `0.10.1` 清空 `DEFAULT_BASE` 后的两个升级边界问题：

- **无缝保留 `v0.8` – `v0.10.0` 本地阅读记录**：清空默认服务器地址后，侧栏打开论文时会优先读取新路径，若新文件尚不存在则自动回退读取旧哈希文件名对应的 `papermind-reading/*.json`（仅做本地文件名哈希，不发起任何网络请求），下次保存时平滑写入新路径，并在恢复备份前保留旧文件副本。
- **修复空 `base` 触发 Login Manager 空串查询**：当未配置自建服务地址时，`account.js` 不再以空字符串调用 `Services.logins.findLogins('', ...)`，避免在 Zotero / Gecko 中触发通配匹配或异常；`ai.js` 的密钥读取也同步加上空地址保护。
- 沿用 `0.10.1` 的全部安全与更新改进：无 Codex CLI 外部进程调用、无默认远程服务器请求、GitHub Releases 自动更新（含 SHA-256 校验与 Zotero `10.*` 兼容）及中英文文档。

下载附件 `papermind-connector.xpi`，在 Zotero「工具 → 插件 → 齿轮 → 从文件安装插件」中安装（已安装 `0.10.1` 的用户可直接通过自动更新升级）。

## English Summary

- **Seamless local reading record compatibility**: Automatically falls back to reading pre-`0.10.1` local `papermind-reading/*.json` hashed filenames (pure local filename lookup, zero network requests) and migrates cleanly to the new filename on next save.
- **Guard against empty-origin Login Manager queries**: `account.js` (`record`, `save`, `logout`) and `ai.js` (`key`) now short-circuit when `base` is empty instead of calling `Services.logins.findLogins('', ...)`.

[安装与连接](https://github.com/lvyrana/litfinch-zotero#安装) · [English README](https://github.com/lvyrana/litfinch-zotero/blob/main/README.en.md) · [隐私说明](https://github.com/lvyrana/litfinch-zotero/blob/main/PRIVACY.md) · [历史版本](https://github.com/lvyrana/litfinch-zotero/releases)
