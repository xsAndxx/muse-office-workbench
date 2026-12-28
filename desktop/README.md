# 管理工作台桌面版

极简派活台桌面程序：顶部员工状态、中间消息流、底部输入派活。接入 Codex / Antigravity（本地 CLI）、公司 GitLab（HTTP API）、Gmail / GitHub（MCP），并预留 Muse 通道。

## 技术选型
Electron：跨平台、生态成熟、本地 CLI/MCP 子进程接入方便；GitHub Actions 的 windows runner 可云端打出 Windows NSIS 安装包。Tauri 包更小但需 Rust 工具链、云端 Windows 构建链路更长，本期优先交付速度选 Electron。

## 构建
- 云端：推送后 GitHub Actions `Build desktop (Windows)` 自动打包，产物在 Actions 的 artifact `muse-office-desktop-win`（.exe 安装包）；也可手动 workflow_dispatch 触发。
- 本地 Windows：双击 `build.cmd`（需 Node 20+），安装包输出到 `desktop/dist/`。
- 开发运行：`cd desktop && npm install && npm start`。

## 员工与接入现状（不假装连通）
| 员工 | 通道 | 现状 |
|---|---|---|
| Muse | 预留 | 本体暂无公开桌面 API 通道，界面有配置位并明确标注未接入；通道开放后填入即可 |
| Codex | 本地 CLI | 派活经 stdin 调用本机 `codex` 命令，需本机已安装并登录 |
| Antigravity | 本地 CLI | 同上，命令名可在员工配置里改 |
| Gmail / GitHub | MCP | 在「MCP 设置」添加对应 MCP server，测试列出工具成功后启用 |
| 公司 GitLab | HTTP API | 在添加员工/设置里填令牌，验证 `/api/v4/user` 成功才上岗 |

- 只显示已授权上岗的员工；添加员工先选类型（AI 编程工具/邮箱/代码仓库/服务器等），授权核验成功才进群。
- 密钥走 Electron safeStorage（系统级加密）存本机 userData，绝不进代码/仓库；系统安全存储不可用时拒绝保存。

## MCP 接入
「MCP 设置」里填名称与启动命令（如 `npx -y @modelcontextprotocol/server-github`），程序以 stdio JSON-RPC 真实启动 server、initialize 并 tools/list，成功才启用。客户端实现见 `src/mcp.js`（tools/call 已封装）。

## 目录
```
desktop/
  package.json        Electron + electron-builder 配置
  build.cmd           Windows 一键构建
  src/main.js         主进程：窗口、IPC、授权核验
  src/preload.js      安全桥（contextIsolation）
  src/index.html      极简派活台界面
  src/renderer.js     界面逻辑
  src/agents.js       Agent 通道（本地CLI/API/Muse预留/MCP）
  src/mcp.js          MCP stdio 客户端
  src/store.js        配置与密钥安全存储
.github/workflows/build-desktop.yml  云端打 Windows 包
```

## 还差什么
- Muse 本体公开通道（等官方开放后接入预留位）。
- Codex/Antigravity CLI 的结构化回执解析（当前 stdin/stdout 文本）。
- Gmail/GitHub MCP server 的默认预置与 OAuth 引导。
- 应用图标与代码签名（未签名安装包 Windows 会弹 SmartScreen 提示）。
