# Browser Recorder

一个轻量级的浏览器扩展，用于录制用户在网页上的操作，生成 AI 可识别的 JSON 脚本。

## 功能特性

- **操作录制**: 捕获点击、输入、选择、滚动等常见操作
- **智能选择器**: 自动生成多种选择器策略（CSS、XPath、语义化）
- **脚本预览**: 实时预览录制的脚本内容
- **回放测试**: 支持在当前页面回放录制的操作
- **快捷键支持**: 按 `Esc` 快速停止录制

## 安装

### Chrome

1. 打开 `chrome://extensions/`
2. 启用"开发者模式"
3. 点击"加载已解压的扩展程序"
4. 选择 `browser-recorder` 文件夹

### Firefox

1. 打开 `about:debugging#/runtime/this-firefox`
2. 点击"临时加载附加组件"
3. 选择 `manifest.json` 文件

## 使用方法

### 1. 开始录制

- 点击扩展图标，在弹出窗口中点击"开始录制"
- 或直接在页面上使用快捷键（在 popup 中选择"开始录制"后）

### 2. 执行操作

在页面上执行你想要录制的操作：

- **点击**: 点击按钮、链接等元素
- **输入**: 在输入框中输入文本
- **选择**: 选择下拉菜单选项
- **滚动**: 滚动页面
- **悬停**: 鼠标悬停到元素上

### 3. 停止录制

- 按 `Esc` 键
- 或点击页面上的录制面板中的"停止录制"按钮

### 4. 查看和使用脚本

录制完成后，会自动弹出脚本预览窗口，你可以：

- **复制脚本**: 点击"复制脚本"按钮
- **下载脚本**: 自行复制保存为 `.json` 文件
- **回放测试**: 点击"回放测试"验证脚本

## 脚本格式

录制的脚本为标准 JSON 格式，包含 `metadata` 和 `actions` 两部分：

```json
{
  "metadata": {
    "version": "1.0",
    "recordedAt": "2024-01-01T10:00:00.000Z",
    "url": "https://example.com/page",
    "title": "Page Title",
    "duration": 12500
  },
  "actions": [
    {
      "id": "action-001",
      "type": "click",
      "selector": {
        "css": "#submit-btn",
        "xpath": "//button[@id='submit-btn']",
        "semantic": { "role": "button", "text": "Submit" }
      },
      "value": null,
      "timestamp": 1000,
      "description": "点击提交按钮"
    }
  ]
}
```

### 支持的操作类型

| 类型 | 描述 | value |
|------|------|-------|
| `click` | 左键点击 | null |
| `input` | 文本输入 | 输入的文本 |
| `select` | 下拉选择 | 选中的值 |
| `checkbox` | 复选框切换 | true/false |
| `scroll` | 页面滚动 | {x, y} |
| `hover` | 鼠标悬停 | null |
| `keypress` | 键盘按键 | 按键名称 |
| `navigate` | 页面导航 | URL |

## AI 集成

录制的脚本可以被 AI 解析并执行：

```javascript
// 解析脚本
const script = JSON.parse(scriptJson);

// 执行每个操作
for (const action of script.actions) {
  switch (action.type) {
    case 'click':
      const element = document.querySelector(action.selector.css);
      element.click();
      break;
    case 'input':
      const input = document.querySelector(action.selector.css);
      input.value = action.value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      break;
    // ...
  }
}
```

## 项目结构

```
browser-recorder/
├── manifest.json         # 扩展配置
├── popup.html/js        # 弹出窗口
├── content-script.js    # 核心录制逻辑
├── background.js        # 后台脚本
├── cli.js               # 命令行转换工具
├── adapters/            # RPA 工具适配器
│   ├── index.js         # 统一转换入口
│   ├── zeroclaw.js      # ZeroClaw 适配器
│   ├── openclaw.js      # OpenClaw 适配器
│   └── copaw.js         # CoPaw 适配器
├── examples/             # 示例和工具
│   ├── player.js        # Node.js 脚本执行器
│   └── sample-script.json
├── icons/               # 图标
└── _locales/           # 本地化文件
```

## RPA 工具适配

Browser Recorder 生成的脚本可以转换为多种 RPA 工具的格式，方便 AI 执行。

### 支持的工具

| 工具 | 格式说明 |
|------|----------|
| **ZeroClaw** | ZeroClaw browser API (navigate, click, fill, select, scroll) |
| **OpenClaw** | OpenClaw CLI commands |
| **CoPaw** | CoPaw browser_use skill format |

### 使用适配器

```bash
# 安装依赖
cd examples && npm install

# 转换脚本为指定格式
node cli.js recording.json -f zeroclaw
node cli.js recording.json -f openclaw
node cli.js recording.json -f copaw

# 转换并输出为 shell 命令
node cli.js recording.json -f zeroclaw -c

# 生成所有格式
node cli.js recording.json

# 生成 AI 提示词
node cli.js recording.json -p
```

### 编程方式使用

```javascript
const { ScriptConverter } = require('./adapters');

const converter = new ScriptConverter('recording.json');
await converter.load();

// 转换为特定格式
const zeroclawScript = converter.to('zeroclaw');
const openclawScript = converter.to('openclaw');
const copawScript = converter.to('copaw');

// 生成 AI 提示词
const prompt = converter.toAiPrompt('zeroclaw');
```

### 各工具转换格式

#### ZeroClaw

```json
{
  "version": "1.0",
  "steps": [
    { "action": "navigate", "params": { "url": "..." } },
    { "action": "click", "params": { "selector": "#btn" } },
    { "action": "fill", "params": { "selector": "input", "value": "..." } }
  ]
}
```

#### OpenClaw

```bash
openclaw browser open https://example.com
openclaw nodes invoke --command browser.click --params '{"selector":"#btn"}'
```

#### CoPaw

```json
{
  "name": "browser-recorder-playback",
  "steps": [
    { "action": "open", "url": "..." },
    { "action": "click", "target": "#btn" },
    { "action": "fill", "target": "input", "value": "..." }
  ]
}
```

## License

MIT
