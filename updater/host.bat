@echo off
rem RAM Guard Native-Messaging-Host (nur fuer die RAM-Guard-Extension erreichbar, siehe allowed_origins)
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0host.ps1"
