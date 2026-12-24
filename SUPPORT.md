# Support

## 常见问题

0.10.7 支持 Zotero 7–11。macOS 上使用独立配置和合成文献，验证了 Zotero 7.0.32、8.0.5、9.0.6、10.0.11 和 11.0 从研雀 0.10.6 升级以及打开插件管理器。测试包括设置、读取旧卡片、密钥更换与移除、精读、翻译、自测、重启、本机检索及停用后重新启用。Zotero 11 另测了多文库标签、独立窗口和移动阅读标签。划词事件由测试脚本触发，模型回复来自本机模拟服务。Windows、Linux 和真实付费模型未在本轮实测。安装与连接见 [README](README.md#安装) / [English README](README.en.md#installation)。

| 问题 | 处理方式 |
|---|---|
| 升级到 Zotero 11 后插件被停用 | 在插件管理器检查更新，或从 [GitHub Releases](https://github.com/lvyrana/litfinch-zotero/releases/latest) 下载最新版 XPI 覆盖安装。继续使用原配置目录。 |
| 没有「研雀」入口 | 先看插件版本，再确认已打开 PDF；旧公开包仍显示 PaperMind，不能按新版阅读台寻找按钮 |
| 点击「在 Zotero 中更新」后版本没变 | 在插件管理器的齿轮菜单中选择「检查更新」。如果管理器没有打开，可从「工具 → 插件」进入。 |
| 使用过自建服务，更新时出现两个小苗按钮 | 0.10.7 可清理旧版遗留的按钮。如仍有重复，重启 Zotero 即可重新载入界面，无需清空配置或删除阅读记录。 |
| 升级后找不到旧卡片 | 确认当前使用原来的 Zotero 配置、文库、账号和服务地址。保留 `papermind-reading/` 目录及备份。 |
| 旧版收不到更新 | 0.10.0 及更早版本可从 GitHub Releases 下载最新 XPI 覆盖安装，升级后使用 GitHub 更新源 |
| 打开阅读台后需要连接 AI | 本地阅读无需登录研雀。生成内容前在「连接 AI」里选择个人 API 或本机模型 |
| Gemini 列表有模型，翻译却返回 404 | 若提示新用户受限，单独检查翻译模型。可将受限的 `gemini-2.5-flash` 换成 `gemini-3.5-flash-lite` 并保存。翻译留空时检查精读模型。 |
| 回答未完成 | 问题仍在输入框，可重新发送。未完成片段只在当前界面临时展示 |
| 当前页没有可读取文字 | 改试摘要或有文字层的页面；当前原生阅读台不提供扫描页 OCR |
| 插件卡片未出现在网页 | 当前未实现自动同步；返回原服务、原账号和原论文查找，不删除本地阅读目录 |
| 回答能显示但解释不准确 | 单列为内容问题，记录页码及错误类型，区分数字错误、关系解释和结论过强 |

一条消息即可反馈：入口与版本、最后一个操作、期望结果、实际提示、系统及 Zotero 版本、大致时间。截图裁剪到必要区域；不要为复现问题反复切换账号或公开完整文献。

## 问题与需求 / Bugs and feature requests

可复现的插件问题和功能建议请提交到 [GitHub Issues](https://github.com/lvyrana/litfinch-zotero/issues/new/choose)。Bug 表单会要求：

- 研雀插件版本；
- Zotero 版本和操作系统；
- 问题发生在哪个阅读操作；
- 简短复现步骤和期望结果；如界面显示报错，再附上不含敏感信息的准确文字。

功能建议表单不要求先判断版本或复现 Bug，只需说明实际阅读问题、建议怎样改，以及现在是否有绕过方法。

维护规则：新 Issue 目标在 2 个工作日内确认收到并完成第一次分流；需要更多材料时写清缺什么，确认是问题时关联修复版本或 PR，需要作者取舍时标明待决定事项。每周维护还会清点本周新增、仍未关闭和超过 7 天没有维护者响应的 Issue，防止漏看。该时限是维护目标，不代表问题会在 2 个工作日内修复。

Please use [GitHub Issues](https://github.com/lvyrana/litfinch-zotero/issues/new/choose) for reproducible bugs and feature requests. The maintainer aims to acknowledge and triage new issues within two working days. The weekly review also checks new, open and unanswered-for-more-than-seven-days issues as a backstop.

不要附加受版权保护的 PDF，也不要提交个人链接、设备 ID、API 密钥、患者信息或未公开敏感资料。涉及安全漏洞时不要创建公开 Issue，改用下方私密入口。

## Data deletion

Do not post a device ID in GitHub Issues. Request server-data deletion through「设置 → 用户反馈」while using the original identity or signed-in account. Describe the requested scope without pasting credentials or personal links. A request is not confirmation that deletion has completed.

Server records, account ownership/sessions, local `papermind-reading/` files, exported Zotero notes and backup copies require separate handling. Logging out or uninstalling the plugin does not delete all of them. The older anonymous-UUID deletion script does not cover the account database or local plugin files; it must not be reported as complete account deletion. Follow [PRIVACY.md](PRIVACY.md#5-保存与删除) and obtain a scope-specific completion report from the service maintainer.

## Security reports

安全漏洞必须通过仓库的 [私密安全报告](https://github.com/lvyrana/litfinch-zotero/security/advisories/new) 提交，流程见 [SECURITY.md](SECURITY.md)。周检只核对私密入口是否仍可用，不复制或汇总漏洞详情。
