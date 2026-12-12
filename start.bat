@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 AlgoVault 刷题记录站...
start "" "http://127.0.0.1:3456"
node server.mjs
pause
