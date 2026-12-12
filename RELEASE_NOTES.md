# 研雀 · LitFinch 0.10.3

**右键「用研雀精读」始终打开本地阅读台。** 即使保留了旧服务地址，打开阅读台也不会发出文献导入请求。启用自建服务入口后，可单独选择「导入到自建服务」，核对目标和题名再发送。上传 PDF 需要主动勾选。

- **回看依据**　选段和「读当前页」保留原文链接。无选段追问会单独记录提问时停留的页码，避免把它当作证据出处。旧卡片保持原样。
- **导出笔记**　Zotero 子笔记和单篇汇报会区分原文、个人笔记和 AI 解读。
- **核对阅读范围**　新回答会显示本次提供的文字范围，标出没有可读文字、读取失败或仅提供节选的情况。
- **断流重试**　回答中断后，问题留在输入框里，可以重新发送。未完成的文字只供临时查看，不会写进历史或备份。
- **换机恢复**　单篇备份恢复时保留卡片标题和创建时间。两台电脑都修改过同一篇记录时，请先分别导出。恢复会替换当前记录，并保留一份本地副本。

## 升级

已安装 0.10.1 或 0.10.2 的用户可在 Zotero 插件管理器中检查更新。仍在使用 0.10.0 或更早版本的用户，请下载本页的 `papermind-connector.xpi`，在「工具 → 插件 → 齿轮 → 从文件安装插件」中覆盖安装。无需卸载。升级前可备份 Zotero 配置目录中的 `papermind-reading/`。

## English

**Opening LitFinch from the item menu now stays local even when a server address is saved.** A separate import command asks you to confirm the destination and paper. Uploading a PDF requires an explicit choice.

- Selected passages and guided pages keep their source links. A question asked without a selection records the reading position separately from evidence. Existing cards are unchanged.
- Zotero notes and briefs distinguish excerpts, personal notes and AI interpretations.
- New replies indicate missing text, extraction failures and partial coverage.
- An interrupted answer stays out of history and backups. The question remains available for retry.
- Restoring a paper’s backup retains card titles and creation dates. Export both copies first if you edited the same paper on two devices. Restore replaces the current record and keeps a local backup.

On 0.10.1 or 0.10.2, check for updates in Zotero. On 0.10.0 or earlier, install the attached `papermind-connector.xpi` over your existing copy using **Tools → Plugins → Install Plugin From File**.

[安装说明](https://github.com/lvyrana/litfinch-zotero/blob/v0.10.3/README.md) · [English guide](https://github.com/lvyrana/litfinch-zotero/blob/v0.10.3/README.en.md) · [Privacy](https://github.com/lvyrana/litfinch-zotero/blob/v0.10.3/PRIVACY.md)
