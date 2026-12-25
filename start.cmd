@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22+ first. & pause & exit /b 1)
if not defined OFFICE_PORT set "OFFICE_PORT=3840"
if not exist "node_modules\three\build\three.module.js" (
  call npm ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 (pause & exit /b 1)
)
node -e "fetch('http://127.0.0.1:'+process.env.OFFICE_PORT+'/api/jobs').then(r=>r.json()).then(d=>process.exit(d.tools?.muse?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  start "" "http://127.0.0.1:%OFFICE_PORT%/"
  exit /b
)
start "" /b node -e "setTimeout(()=>require('child_process').spawn('explorer.exe',['http://127.0.0.1:'+process.env.OFFICE_PORT+'/'],{windowsHide:true}),950)"
node server.mjs
if errorlevel 1 pause
