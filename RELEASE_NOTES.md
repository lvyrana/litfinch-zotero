# 研雀 · LitFinch 0.10.4

**Gemini 的模型列表里有时会出现新用户无法调用的模型。** 这次更新让限制在选模型时就能看见。

- 使用 Google 官方 OpenAI 兼容接口时，精读和翻译下拉列表会标出已知限制。手动填写或翻译沿用精读模型时，也会显示提示。
- 如果 Google 明确返回新用户无法使用该模型，研雀会指出需要调整的设置。遇到 `gemini-2.5-flash` 受限时，可改选 `gemini-3.5-flash-lite` 并保存。
- 「检查连接」能识别带或不带 `models/` 的 Google 模型名。检查只获取模型列表，不发送生成请求。未标注的模型仍可能需要额外权限。现有模型选择保持不变。

## 升级

0.10.1 至 0.10.3 可在 Zotero 插件管理器检查更新。0.10.0 或更早版本请下载本页的 `papermind-connector.xpi`，在「工具 → 插件 → 齿轮 → 从文件安装插件」中覆盖安装，无需卸载。

## English

LitFinch now flags known new-user restrictions in the reading and translation model pickers for Google's OpenAI-compatible API. The same warnings appear for typed model names and shared settings. When Google explicitly refuses access for new users, the message identifies the affected setting. If `gemini-2.5-flash` is restricted, try `gemini-3.5-flash-lite`.

The connection check accepts Google model names with or without `models/`. It only retrieves the list. Unmarked models may still require access. LitFinch keeps your existing model choices.

On 0.10.1 through 0.10.3, check for updates in Zotero. On 0.10.0 or earlier, install the attached `papermind-connector.xpi` over your existing copy using **Tools → Plugins → Install Plugin From File**.

[安装说明](https://github.com/lvyrana/litfinch-zotero/blob/v0.10.4/README.md) · [English guide](https://github.com/lvyrana/litfinch-zotero/blob/v0.10.4/README.en.md) · [Privacy](https://github.com/lvyrana/litfinch-zotero/blob/v0.10.4/PRIVACY.md)
