# English Word OCR & Translator

浏览器扩充功能（Edge Extension），透过截图 OCR 辨识英文单字，使用 DeepSeek AI 即时翻译并建立个人单字库。

## 功能

- **OCR 选取单字** — 自订快捷键或右键选单启用，拖曳滑鼠绘制矩形选取英文单字
- **AI 翻译与例句** — 使用 DeepSeek API 生成中文翻译、词性、英文例句及例句中文翻译
- **卡片式单字库** — 所有单字以卡片布局展示，支援搜寻、排序（钉选优先 / 最新 / A-Z）
- **浮动钉选视窗** — 被钉选的单字显示在网页右下角的浮动视窗中，可拖曳、缩到最小
- **本机储存** — 所有资料储存于浏览器本机（`chrome.storage.local`），不上传至任何伺服器（仅调用 DeepSeek API）

## 安装

1. 开启 Edge 浏览器，进入 `edge://extensions`
2. 开启「开发人员模式」
3. 点击「载入解压缩」
4. 选取 `edge-extension/` 资料夹
5. 载入后点击「**重新加载**」确保所有功能生效

## 自订快速键

扩充功能没有预设快捷键。请自行在浏览器中设定：

1. 进入 `edge://extensions/shortcuts`
2. 找到「English Word OCR & Translator」
3. 在「Activate OCR mode」旁边输入你要的快速键（例如 `Ctrl+Shift+Z`）

## 初次设定

1. 安装后点击浏览器工具列上的扩充功能图示
2. 点击「**⚙️ 设定 API Key**」
3. 在 [DeepSeek Platform](https://platform.deepseek.com/api_keys) 取得 API Key
4. 输入 API Key 后点击「储存设定」

## 使用方式

### 选取并翻译单字

1. 在任何英文网页上按**你设定的快捷键**，或在网页空白处点击**右键 →  OCR 选取英文单字**
2. 画面会出现当前网页的截图覆盖层
3. **拖曳滑鼠**绘制矩形，框住你要查询的英文单字
4. 放开滑鼠后，OCR 自动辨识文字，AI 即时生成翻译与例句
5. 翻译结果会在画面右上角显示，并自动存入单字库

| 操作 | 说明 |
|------|------|
| 自订快捷键 | 启用 OCR 选取模式 |
| 拖曳滑鼠 | 绘制选取矩形 |
| `ESC` 键 | 取消选取 |
| 滑鼠右键 | 取消选取 |

### 管理单字库

1. 点击扩充功能图示 →「**📚 开启单字列表**」
2. 在单字列表页面中：
   - **搜寻**：在上方搜寻框输入单字
   - **排序**：切换钉选优先 / 最新 / A-Z
   - **钉选**：点击卡片上的「📌 钉选」按钮，该单字会显示在浮动视窗
   - **删除**：点击「🗑 删除」按钮并确认

### 浮动钉选视窗

- 被钉选的单字会自动出现在网页**右下角**的浮动视窗
- 可拖曳标题列移动位置
- 点击「▁」按钮将视窗缩到最小（点击圆形按钮可展开）
- 点击「✕」按钮关闭浮动视窗
- 在浮动视窗中点击单字旁的「✕」可取消钉选

## 架构

```
edge-extension/
├── manifest.json          # Extension 设定（Manifest V3）
├── background.js          # Service Worker：右键选单、快速键、DeepSeek API
├── content/               # Content Scripts：覆盖层 + 截图裁切 + 浮动视窗
├── popup/                 # 扩充功能弹出面板
├── pages/                 # 单字列表页面、设定页面
├── utils/                 # 储存工具
└── icons/                 # 图示
```

- **OCR + 翻译**：[DeepSeek Vision API](https://platform.deepseek.com/) — 截图直接传给 AI，一次完成辨识 + 翻译 + 词性 + 例句，无需任何本机 OCR 引擎
- **储存**：`chrome.storage.local` — 本机储存，不依赖外部伺服器

## 权限说明

| 权限 | 用途 |
|------|------|
| `activeTab` | 截取目前分页截图以进行 OCR |
| `storage` | 储存单字资料与 API Key |
| `contextMenus` | 注册右键选单选项 |
| `scripting` | 动态注入 content script 和通知 |
| `<all_urls>` | 在所有网页注入 content script |

## 注意事项

- 需要 DeepSeek API Key 才能使用（OCR 和翻译都由 DeepSeek 处理）
- DeepSeek API Key 储存于本机 `chrome.storage.local`，不会同步到其他装置
- 单字资料仅在本地储存，清除浏览器资料时会一并删除
