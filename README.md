# Gemini Deep Research Exporter (Markdown) — Community Fix / 社区修复版

Unofficial community patch (**v0.2.1**) of the Chrome extension **Gemini Deep Research Exporter (Markdown)**. It restores Deep Research export on Gemini's **December 2026 "islands" React web UI** and rebuilds the references list into a clean, one-source-per-line Markdown list.

> **Not affiliated with, sponsored by, or endorsed by the original author (tinysoft.online) or Google.**
> Original extension: [Chrome Web Store — `cihgcaoagikkalihppohhhhlkafeaomc`](https://chromewebstore.google.com/detail/gemini-deep-research-expo/cihgcaoagikkalihppohhhhlkafeaomc) (v0.2.0, published by **tinysoft.online**). See [`NOTICE.md`](NOTICE.md) for full attribution and license scope.

[中文说明](#中文说明) · [English](#english)

---

## 中文说明

### 背景与根因

原版扩展 v0.2.0 发布于 2026-01-31。2026-12-20 前后，Gemini 网页端切换到了新的 React `islands` 前端，Deep Research 报告的 DOM 结构随之改变：

| | 旧版 UI（原版扩展可用） | 新版 UI（2026-12-20 起） |
|---|---|---|
| 报告容器 | `<deep-research-immersive-panel>` / `.attachment-container.deep-research` | `<aside>` 内的 `[data-testid="side-panel-deep-research-content"]`（外层 `[data-testid="deep-research-toolbar"]`） |
| 报告标题 | 面板内 `h1` | `h1[data-testid="deep-research-report-title"]` |
| 来源列表 | `deep-research-source-lists` / `.source-list` | 卡片网格 `a[data-testid^="source-card-"]` |
| 正文内联引用 | `<sup data-turn-source-index>` + `sources-carousel-inline` | 无可点击链接信息的 `<button>` chip（只含站点名） |

由此导致两个问题：

1. **不手动选中文字，右下角绿色导出按钮不显示**：原版显示条件只查旧选择器 `querySelector(".attachment-container.deep-research, deep-research-immersive-panel")`，在新版页面上永远匹配不到，只能靠产生文字选区才显示。
2. **全选（Ctrl+A）后导出排版变差**：全选走通用选区转换分支，正文里 160+ 张来源卡片是 160+ 个 `<a>`，被逐个转成 `[域名[编号]标题摘要](url)` 后首尾相连挤成一行；内联引用是 `<button>`，被当成 UI 按钮直接删掉。

### 修复内容

- **按钮检测**：新增 `[data-testid="side-panel-deep-research-content"]` 与 `[data-testid="deep-research-toolbar"]`，同时保留旧版选择器。
- **新版报告提取（无选区时）**：
  - 克隆 `side-panel-deep-research-content`；
  - 去掉按钮/图标、“思考过程”折叠面板（`thought-accordion`）、生成中横幅、代码块/表格工具条等 UI 噪音；
  - 去掉 Gemini 自动生成的来源卡片区，按 `a[data-testid^="source-card-"]` 重新生成干净的 `## 参考来源` 列表：每条来源一行 `- [**域名 [序号]** 标题](url)`，不带摘要；
  - 正文第一个标题若与报告标题重复则自动去重（与网页显示一致）。
- **全选导出**：如果选区完整覆盖报告面板（Ctrl+A 属于这种情况），改用结构化提取，不再走原始选区转换。
- **旧版兼容**：保留旧版 `deep-research-immersive-panel` / `sources-carousel-inline` 等逻辑；匹配地址从 `https://gemini.google.com/app*` 放宽到 `https://gemini.google.com/*`。
- **默认开启 “Include References”**：原版默认关闭；本修复版默认开启，可在绿色按钮右侧小箭头菜单中随时开关。
- **与商店版共存**：使用独立 wrapper id（`gemini-exporter-wrapper-v2`）。即使暂时没有禁用商店版，修复版按钮仍会显示（位于上方 60px）；但**仍建议禁用/移除商店版**，避免两个按钮同时出现。

### 安装（Chrome / Edge 手动加载）

0. `git clone https://github.com/Tao-Yida/gemini-deep-research-exporter.git`（或直接下载本仓库 ZIP 并解压）。
1. 打开 `chrome://extensions`。
2. 找到商店版 **Gemini 深度研究导出器 (Markdown)**，**关闭或移除**它（推荐）。
3. 打开右上角 **开发者模式**。
4. 点击 **加载已解压的扩展程序**，选择本仓库目录（包含 `manifest.json` 的那一层）。
5. 回到 Gemini 标签页刷新（F5）。打开 Deep Research 结果，右下角会直接出现绿色导出按钮，无需先选中文字。

权限只有一个 `storage`（保存“Include References”开关），无任何网络请求或数据上传。

### 已知限制

- 新版 Gemini 正文里的引用是 `<button>` chip，DOM 中只有站点名（如 `arxiv.org`），没有 URL 或来源序号，因此**无法恢复旧版那种正文内联 `<sup>[[n](url)]</sup>` 引用**；这些 chip 在导出时会被清理。参考文献列表、标题层级、表格、公式、代码块、列表、图片、加粗等均可正常还原（Gemini 自带的“复制报告”同样不保留内联引用）。
- DOM 依赖型扩展：若 Gemini 未来再次改版，优先修改 `src/content.js` 顶部的 `DEEP_RESEARCH_SELECTOR`、`NEW_PANEL_SELECTOR`、`REPORT_TITLE_SELECTOR`、`SOURCE_CARD_SELECTOR` 四个常量。

### 文件结构

```
manifest.json          MV3 清单（v0.2.1，仅 storage 权限）
src/content.js         修复后的内容脚本（可读源码）
src/styles.css         原样式 + 与旧版共存时的上移规则
icons/                 原图标
_locales/              原多语言文案（en / es / ja / ko / zh_CN）
tests/                 jsdom 回归测试与 DOM 夹具
NOTICE.md              原作者署名与许可范围说明
LICENSE                本仓库补丁代码的 MIT 许可
```

### 测试

```bash
npm install
npm test
```

测试用 jsdom 构造了新版 React 面板（`data-testid="side-panel-deep-research-content"`、source cards、citation chips、思考过程等）、旧版面板和普通聊天页三种夹具，覆盖：按钮显隐、无选区导出排版、来源列表逐行输出、全选回退、重复标题去重、旧版兼容、`Include References` 开关。

### 许可与署名

- 原始扩展、图标与多语言文案：© **tinysoft.online**（原商店包未附 LICENSE；本仓库不主张对原始部分的所有权，也无法替原作者授权）。详见 [`NOTICE.md`](NOTICE.md)。
- 本仓库新增的补丁与修改（2026-12 新版 UI 适配、`src/content.js` 可读重写等）：MIT，见 [`LICENSE`](LICENSE)。
- 若你是原作者并希望本仓库修改署名或下架，请通过 Issue 联系。

---

## English

### What was broken

Gemini's web app switched to a new React "islands" frontend around **2026-12-20**. The original extension (store v0.2.0, published 2026-01-31) hard-coded the old Deep Research DOM:

- Visibility check only queried `.attachment-container.deep-research, deep-research-immersive-panel` → never matched on the new UI, so the green export button only appeared after manually selecting text.
- Select-all export went through the raw selection serializer: the 160+ source cards (`a[data-testid^="source-card-"]`) were converted into `[domain[n]title snippet](url)` chunks concatenated on a single line, and inline citation chips (`<button>`) were stripped as UI buttons.

### What this patch changes

- Detects the new report container `[data-testid="side-panel-deep-research-content"]` and `[data-testid="deep-research-toolbar"]` (legacy selectors kept).
- Extracts the new report DOM without a selection: removes buttons/icons, the `thought-accordion`, progress banner, code/table toolbars and other chrome; drops the auto-generated source-card grid and rebuilds a clean `## Sources`-style list (`mdSourcesHeading` from locales) with one bullet per card: `- [**domain [n]** title](url)`.
- De-duplicates the first body heading when it repeats the report title (matches Gemini's own rendering).
- If the selection fully covers the report panel (e.g. Ctrl+A), uses the structured extractor instead of raw selection HTML.
- Legacy UI support is preserved; match pattern widened from `https://gemini.google.com/app*` to `https://gemini.google.com/*`.
- "Include References" defaults to **on** in this build (original default was off); toggle it from the chevron menu.
- Uses a separate wrapper id so it can coexist with the store build (ours is offset 60px above if the old wrapper exists). Still, disable/remove the store build to avoid two buttons.
- Permissions: only `storage`; no network requests, no data collection.

### Install (unpacked)

0. `git clone https://github.com/Tao-Yida/gemini-deep-research-exporter.git` (or download and extract the repository ZIP).
1. Open `chrome://extensions`.
2. Disable or remove the store version of **Gemini Deep Research Exporter (Markdown)**.
3. Enable **Developer mode**.
4. Click **Load unpacked** and pick this repository root (the folder containing `manifest.json`).
5. Reload Gemini, open a Deep Research result — the green button shows up without selecting text first.

### Known limitation

Inline citations in the new Gemini UI are `<button>` chips containing only site names (no URL, no source index in the DOM). They cannot be restored as clickable inline references, so they are removed during export. Headings, tables, LaTeX math, code blocks, lists, images, bold text and the rebuilt references list all survive. Gemini's own "Copy report" also drops inline citations.

### Test

```bash
npm install
npm test
```

### License & attribution

- Original extension code, icons and locale strings: © **tinysoft.online** (the store package shipped no LICENSE file; this repository does not claim ownership of the original parts). See [`NOTICE.md`](NOTICE.md).
- Patch and modifications in this repository: MIT, see [`LICENSE`](LICENSE).
- Not affiliated with tinysoft.online or Google.
