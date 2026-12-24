# 研雀 · LitFinch 隐私说明

适用版本 0.10.7 · 更新日期 2026-12-25

## 检查更新与反馈

「自动更新」只调整 Zotero 对研雀的更新偏好。点击「在 Zotero 中更新」会打开插件管理器。手动更新与后台更新的下载和安装均由 Zotero 负责。开启时打开研雀设置，或主动点击「检查更新」时，研雀从 GitHub 获取公开版本清单。请求不附带阅读内容、账号或 API 密钥。GitHub 可接收 IP 等常规网络信息。自动检查在本次运行中复用六小时内的成功结果。研雀设置页不收集使用统计。

页底「功能建议」与「反馈问题」在浏览器打开 GitHub 公开表单，链接只指定模板，不附带本机版本、文献或账号信息。提交前请移除敏感信息。

## 查记录与本地 Personal Agent 接入

「本次会话」在内存中仅保留最近一次已授权查询的成功或失败状态。重启或关闭接入即清除。

「查记录」只在当前身份的个人库中检索已保存的阅读记录，不调用模型，不建立额外的全文副本。群组库、未发送草稿、自测、汇报和 API 密钥不在检索范围内。

本地 Personal Agent 接入默认关闭。开启「允许本地 Personal Agent 接入」后，接入研雀的本机助手可查询授权范围内的题名、保存时间、卡片、带读或问答，以及关联的 Zotero 条目和原文链接。此接口仅提供只读访问。查询不会读取 PDF 全文。卡片和对话可能含原文摘录或私人想法。助手可能将结果发送给云端 AI 服务或保留在聊天记录里，使用前请确认接收方可信。

连接程序通过标准输入输出与助手通信，通过 Zotero 本机回环接口查阅记录。Zotero 配置目录下的 `litfinch-agent/session.json` 存放端口和本次连接凭据。同一系统账号下能读取该文件的程序可能使用该授权，请勿分享。重启会更换凭据。关闭开关会立即撤销授权，不影响本地搜索，也无法收回此前已交给助手的内容。停用前建议先关闭访问并从助手移除相应配置。

## 本地保存

PDF 由 Zotero 管理。卡片、带读、对话、自测、汇报和已保存草稿位于 Zotero 配置目录的 `papermind-reading/`，以本机账户可读取的 JSON 文件保存，由操作系统账户保护。阅读记录通过插件的导出与恢复功能备份；保存到 Zotero 子笔记的内容按个人 Zotero 同步与群组设置处理。

连接方式、API 地址和模型名保存在首选项；API 密钥保存在本机 Zotero / Firefox Login Manager。

## 文献列表中的单篇翻译

「翻译标题」只发送当前文献的标题，「翻译摘要」只发送当前文献的摘要。请求使用个人翻译模型，翻译模型留空时使用精读模型。译文存入 Zotero 条目「其他」字段，遵循 Zotero 的同步与群组共享设置。查看已有译文不会发起 AI 请求。

## AI 请求

点击带读、追问、自测或翻译等 AI 操作时，当前任务需要的题名、摘要、页码、选段、论文文字及相关对话或卡片直接发送到个人选择的 AI 服务。除「读摘要」只发题名和摘要外，期刊长度的论文通常发送全文文字，更长的文档发送挑选的页面。PDF 文件本身留在 Zotero。AI 提供商按自己的数据政策处理接收的文字；研雀维护者的服务器退出这条调用链。

自测的学习进度由本篇已完成的自测记录在本机生成。继续练习时会带上最近的自测对话，复习时还可带上同一知识点之前的反馈。打开自测栏或查看进度不会发起模型请求。

「检查连接」只读取服务的模型列表。Google 明确拒绝新用户使用某个模型时，研雀在本次会话的内存中标记该模型名，不保存错误原文。个人 API 使用 HTTPS；本机模型可使用 loopback HTTP。携带凭据的请求要求服务直接响应，连接错误在阅读台显示。

## 备份、恢复与清理

「导出笔记」将题名和勾选的内容写入指定位置，可选附页码与卡片译文，不含未发送的草稿。Markdown 和纯文本仅供阅读。「导出本篇完整阅读记录」生成可恢复的 JSON，含本篇阅读记录和未发送的提问草稿。文件可能包含原文摘录和私人笔记，请妥善保管。PDF 与 API 密钥分别由 Zotero 和 Login Manager 管理。单篇备份上限 15 MB，导出和恢复均检查字段长度，超限时中止。恢复时核对 Zotero 条目 key，先保留当前文件副本，再写入记录。换电脑前保存备份，并单独处理 Zotero 文库与 PDF。

卸载后，本地阅读文件继续保留。清理记录时先关闭 Zotero，再将 `papermind-reading/` 移至废纸篓；密钥通过「移除本机密钥」清理。

## 旧网站资料与自建服务

旧网站资料保留在原云端空间，可用原账号查看、导出、下载和删除。云端 JSON 用作个人档案，PDF 与图表分别下载；插件恢复入口使用本篇导出的备份文件。历史备份按原维护流程保留和轮换。访问网站会产生时间、IP 和接口路径等基础设施日志。

「研雀 → 精读」始终打开本地阅读台。只有选择「导入到自建服务」并确认题名和目标，插件才向该服务发送文献信息。勾选上传 PDF 后，附件发送至自建服务或其配置的 Vercel Blob 存储。阅读台、记录检索和备份恢复只在本机查找历史文件。旧版域名仅作为旧文件名的哈希输入，不会用作连接地址。自建服务的入口和地址取自单独保存的设置。

[安全反馈](SECURITY.md) · [版本说明](RELEASE_NOTES.md) · [0.7.1 历史政策](https://github.com/lvyrana/litfinch-zotero/blob/v0.7.1/PRIVACY.md)

**English summary:** Reading records stay in the user's Zotero profile (`papermind-reading/`). Personal API requests go directly to the user-configured HTTPS or local loopback OpenAI-compatible provider; no developer server is contacted by default and no external CLI subprocess is launched. Full JSON backups include the chat draft. Selective Markdown or text exports omit it. With automatic updates enabled, opening settings checks the public GitHub release manifest using a six-hour cache. Zotero manages both manual and background updates. The legacy filename prefix is used only for local lookups. Opening the reading pane is local, including when a server address is saved. A separate command asks for confirmation before importing to a self-hosted service. PDF upload is off by default.
