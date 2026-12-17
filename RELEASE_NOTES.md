# 研雀 · LitFinch 0.10.5

**读完一篇论文，试试用自己的话说清楚它解决了什么问题。** 在阅读台打开「自测 → 开始自测」，研雀会从一个入门问题开始。答到一半卡住了，可以说「我没听懂」，也可以直接点「直接讲解」。

- **自测**　一次一道题，可随时调节难度。「本篇学习进度」分别记录研究问题、研究方法、主要发现和证据边界，后续穿插复习。旧题仍可回看。
- **单篇翻译**　右键一篇文献，选择「研雀 → 翻译标题」或「翻译摘要」。译文自动存入「其他」字段，保留原文，成功后不弹窗。
- **查记录**　按题名、卡片或问答检索个人库中的阅读记录，回看上下文。检索在本机完成，无需调用模型。
- **设置与导出**　点击小苗进入阅读台。设置页支持预填服务商地址、检查版本和管理自动更新。可按内容导出 Markdown 或纯文本，迁移记录请使用完整 JSON 备份。
- **Personal Agent**　可另行配置本地 MCP 连接程序，按授权范围只读查询个人库记录。默认关闭。Agent 可能将结果发往云端，详见[接入说明](https://github.com/lvyrana/litfinch-zotero/blob/v0.10.5/README.md#允许本地-personal-agent-接入)。

感谢 Jane Street 开源 [socratic-tutor](https://github.com/janestreet/agent_skills/tree/master/socratic-tutor)。研雀针对单篇论文改编了其中的教学方法。

## 升级

0.10.1 及以上版本可在 Zotero 插件管理器检查更新。更早版本请下载本页的 `papermind-connector.xpi`，在「工具 → 插件 → 齿轮 → 从文件安装插件」中覆盖安装，无需卸载。

## English

Open **自测 → 开始自测** for guided practice on a single paper. Adjust the difficulty, ask for an explanation, and revisit earlier questions. The new self-quiz adapts Jane Street’s socratic-tutor.

Right-click one item to translate its title or abstract into Zotero Extra. Search saved reading records locally, export selected notes as Markdown or plain text, or use a full JSON backup to transfer records. Settings include provider presets and update controls. Optional read-only MCP access requires a separate local adapter and is off by default. An agent may forward results to a cloud service.

On 0.10.1 or later, check for updates in Zotero. On older versions, install the attached `papermind-connector.xpi` over your current copy via **Tools → Plugins → Install Plugin From File**.
