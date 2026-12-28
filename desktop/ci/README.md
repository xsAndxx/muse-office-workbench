# CI 说明
GitHub App 集成无 workflows 权限，无法由 Muse 直接推送 .github/workflows/。
请老大在 GitHub 网页把本目录 build-desktop.yml 的内容复制到仓库 .github/workflows/build-desktop.yml（打开该文件 → 编辑 → 全选粘贴 → Commit）。

之后：
- 推送 desktop/ 变更 → 自动在 windows runner 打包，安装包在 Actions artifact `muse-office-desktop-win` 里下载。
- 发布新版本：先把 desktop/package.json 的 version 改好并推送，再打 tag（如 `v0.2.0`）推送 → CI 打包并发布到 GitHub Release；已安装的旧版启动后自动检查更新，也可在界面右上角「检查更新」手动检查，下载后点「重启安装」完成升级。
