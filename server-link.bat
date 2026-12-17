@echo off
rem Connects this PC to the live site (leads.peersglobal.com). Keep this PC on with Peers Leads running.
start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0server-link.ps1"
echo Server link started. You can close this window.
timeout /t 3 >nul
