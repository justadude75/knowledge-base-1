@echo off
REM Wrapper script for external-notifier.ts
REM Sends notifications to configured webhooks

cd /d "%~dp0"
call npx ts-node external-notifier.ts
exit /b 0
