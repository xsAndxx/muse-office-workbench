# 管理工作台桌面版

QQ/微信式群聊派活台桌面程序：左侧会话/员工列表、右侧群聊消息流、底部输入 @点名派活。接入 Codex / Antigravity（本地 CLI）、公司 GitLab（HTTP API）、Gmail / GitHub（MCP），预留 Muse 通道，支持 GitHub Releases 自动更新。

## 界面设计借鉴（主流 agent 客户端调研）
- **Codex / ChatGPT 桌面版**：左侧栏分组导航（Pinned / Projects / Chats）、置顶会话、底部大输入框「Do anything」、@ 引用其他线程、What's new 更新提示。借鉴：左侧列表分组（群聊 / 员工）、置顶群会话、@点名、更新横幅提示。
- **Cursor（Agents Window）**：多 agent 并行、agent 列表带状态、一窗管理多个会话。借鉴：员工列表状态点（待命/忙/未接入）、多 @ 依次派活。
- **Antigravity（Manager Surface）**：任务收件箱、看 agent 在忙什么、哪些任务等你回复。借鉴：未读角标、最后消息预览、「正在输入」处理中状态。
- **Claude 桌面版**：极简克制、深浅色模式、输入框为中心。借鉴：浅色清爽 + 深色模式切换（跟随系统、可手动切、记住选择）。
- **QQ / 微信群聊**：会话列表（头像/名称/预览/时间/未读角标）、气泡（自己右绿、对方左白）、头像+昵称+时间、时间分隔条、@成员菜单、Enter 发送 Shift+Enter 换行。

## 界面说明

- v0.6.0 组件美化（借鉴 [oil-oil/draw-ui](https://github.com/oil-oil/draw-ui)，MIT）：draw-ui 是给 Agent 的 UI 设计 Skill 而非组件库，无可直接引入的组件；借鉴其方法——先定视觉方向与业务主次（安静调度台：孔雀绿一色主导、香槟金≤10% 点缀）、不套同一种卡片模板、组件全部代码化（图片只留给拟人头像）、真实截图对照迭代。统一设计令牌（3 级圆角/3 级阴影/深浅色同构），美化按钮、输入框、气泡、列表项、卡片、角标、@菜单、弹窗/表单、开关样式与滚动条，加键盘焦点环与减少动态效果适配。

- v0.5.0 左右分工去重：左侧=会话列表（工作台群置顶 + 与每位员工的私聊会话，点进私聊派活，未读/最后消息/时间）；右侧群聊时=群公告+成员角色/状态/额度（点成员进私聊），私聊时=该员工详情卡（状态/通道/命令或地址/额度/最近任务）。
- v0.4.0 设计语言重构（参考 Codex/Antigravity/微信/QQ）：最左窄图标导航栏 + 会话/员工列表 + 群聊主区三栏，主区为大圆角卡片；可收起右侧群成员栏（群公告+成员角色标签）；底部居中悬浮大圆角输入框（＋添加、派给对象选择、圆形发送）；大留白欢迎语；添加员工/MCP 改插件市场式预置卡片。
- v0.3.0 精致化：员工拟人形象圆形头像（群头像四人拼贴）、暖米白+深孔雀绿+香槟金配色、毛玻璃侧栏/顶栏、圆角微阴影气泡、悬浮输入卡、消息入场与正在输入动效、思源字体栈（标题衬线点缀）、美化滚动条与欢迎区。
- 左侧：老大信息+版本号、搜索员工、置顶「工作台群」、员工列表（头像首字母、状态点、未读角标、最后消息预览、时间）；点员工即点名派活对象。
- 右侧：群名+成员数、成员状态一行、深色切换、检查更新；消息流气泡+时间分隔；处理中显示「正在输入」动画。
- 输入：Enter 发送、Shift+Enter 换行；输入 @ 弹出员工菜单（↑↓ 选择、Enter 确认），可 @ 多人依次派活；无 @ 时派给左侧选中的员工（输入框上方有「派给 @X」提示，可取消）。
- 只显示已授权上岗的员工；Muse 预留位标注「未接入」，不假装连通。

## 检查更新（自动更新）
- 机制：`electron-updater` + GitHub Releases（仓库 xsAndxx/muse-office-workbench）。
- 使用：启动后自动检查；右上角「检查更新」手动检查——无新版提示「已是最新版本」，有新版出现横幅，点「下载更新」看进度，下载完点「重启安装」；没立刻重启的，退出应用时自动安装。
- 发布新版：改 `desktop/package.json` 的 `version` 并推送，再打同版本 tag（如 `v0.4.0`）推送，CI 自动打包并发布 Release（安装包 + latest.yml）。
- 开发模式（`npm start` 未打包）无法检查更新，界面会如实提示。

## 技术选型
Electron：跨平台、生态成熟、本地 CLI/MCP 子进程接入方便；GitHub Actions 的 windows runner 可云端打出 Windows NSIS 安装包。Tauri 包更小但需 Rust 工具链、云端 Windows 构建链路更长，本期优先交付速度选 Electron。

## 构建
- 云端：推送后 GitHub Actions `Build desktop (Windows)` 自动打包，产物在 Actions 的 artifact `muse-office-desktop-win`（.exe 安装包）；打 `v*` tag 则发布到 GitHub Release 供自动更新。workflow 模板在 `desktop/ci/`，需手动同步到 `.github/workflows/`（GitHub App 无 workflows 权限，见 ci/README.md）。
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

- 添加员工先选类型（AI 编程工具/邮箱/代码仓库/服务器等），授权核验成功才进群。
- 密钥走 Electron safeStorage（系统级加密）存本机 userData，绝不进代码/仓库；系统安全存储不可用时拒绝保存。

## MCP 接入
「MCP 设置」里填名称与启动命令（如 `npx -y @modelcontextprotocol/server-github`），程序以 stdio JSON-RPC 真实启动 server、initialize 并 tools/list，成功才启用。客户端实现见 `src/mcp.js`（tools/call 已封装）。

## 目录
```
desktop/
  package.json        Electron + electron-builder 配置（含 GitHub 发布源）
  build.cmd           Windows 一键构建
  ci/                 GitHub Actions workflow 模板（手动同步到 .github/workflows/）
  src/main.js         主进程：窗口、IPC、授权核验、更新 IPC
  src/preload.js      安全桥（contextIsolation）
  src/index.html      QQ/微信群聊式界面
  src/renderer.js     界面逻辑（会话列表/@点名/深色/更新 UI）
  src/avatars.js      员工拟人形象头像（内嵌数据）
  src/updater.js      electron-updater 自动更新
  src/agents.js       Agent 通道（本地CLI/API/Muse预留/MCP）
  src/mcp.js          MCP stdio 客户端
  src/store.js        配置与密钥安全存储
```

## 还差什么
- Muse 本体公开通道（等官方开放后接入预留位）。
- Codex/Antigravity CLI 的结构化回执解析（当前 stdin/stdout 文本）。
- Gmail/GitHub MCP server 的默认预置与 OAuth 引导。
- 应用图标与代码签名（未签名安装包 Windows 会弹 SmartScreen 提示；自动更新也建议签名后更稳）。
