# CI 说明
GitHub App 集成无 workflows 权限，无法由 Muse 直接推送 .github/workflows/。
请老大在 GitHub 网页把本目录 build-desktop.yml 复制到仓库 .github/workflows/build-desktop.yml（Add file → Create new file），之后推送 desktop/ 变更即自动在 windows runner 打包，安装包在 Actions artifact 里下载。
