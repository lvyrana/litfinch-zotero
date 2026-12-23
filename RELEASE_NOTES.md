# 研雀 · LitFinch 0.10.6

**支持 Zotero 11，继续兼容 Zotero 7–10。** 使用同一个 Zotero 配置目录升级时，原来的阅读记录、模型设置和已保存的密钥可以继续使用。

- **多文库与多窗口**　切换文库标签时，阅读台跟随当前选中的文献。同一篇 PDF 可以在两个窗口分别划词，临时选段随阅读标签移动。卡片和历史仍按文献共用。
- **个人 AI**　适配 Zotero 11 的密码管理器，可读取、更换和移除原先保存的密钥。沿用旧版的服务地址和账号分区。
- **阅读和重试**　修复部分 PDF 加载后总页数停在「?」的问题。停止回答后立即重试时，新回答可以正常刷新。

## 升级

安装了 0.10.1 及以上版本，可在 Zotero 插件管理器检查更新。若旧插件已停用或未收到更新，下载下方的 `papermind-connector.xpi`，在「工具 → 插件 → 齿轮 → 从文件安装插件」中覆盖安装。无需先卸载。

在 macOS 的 Zotero 7.0.32、8.0.5、9.0.6、10.0.11 和 11.0 中验证了升级与重启。使用独立测试文库和本机模拟的 AI 服务。Windows、Linux 及真实付费模型未在本轮实测。

## English

**Zotero 7–11 are supported.** Library tabs follow the current item. Each PDF reader keeps its own selection when moved between windows. Cards and history remain shared for the same paper.

This release supports the new Zotero 11 password manager, refreshes page counts after loading, and fixes an immediate retry after stopping a response.

Check for plugin updates or install `papermind-connector.xpi` over the previous version in the same Zotero profile. Upgrade and restart checks used isolated libraries on macOS and a simulated local AI endpoint.
