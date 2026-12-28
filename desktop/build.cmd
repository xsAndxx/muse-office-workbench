@echo off
chcp 65001 >nul
echo 安装依赖并打包 Windows 安装包...
call npm install || exit /b 1
call npm run check || exit /b 1
call npm run dist || exit /b 1
echo 完成，安装包在 dist 目录
pause
