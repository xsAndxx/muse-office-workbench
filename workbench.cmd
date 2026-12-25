@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22+ first. & pause & exit /b 1)
if not exist ".data\auto.json" (
  echo Read README.md and configure .data\auto.json before enabling automatic calls.
  pause
  exit /b 1
)
if not exist "node_modules\three\build\three.module.js" (
  call npm ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 (pause & exit /b 1)
)
set "OFFICE_PORT=3840"
set "browser=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%browser%" set "browser=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not exist "%browser%" set "browser=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%browser%" (echo Please open Muse on this computer. & pause & exit /b 1)
title Muse Office
start "" "%browser%" --app=https://muse.ai/library/artifacts/guan-li-gong-zuo-tai
node -e "fetch('http://127.0.0.1:3840/api/jobs').then(r=>r.json()).then(d=>process.exit(d.bridge?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 exit /b 0
node server.mjs
if errorlevel 1 pause
