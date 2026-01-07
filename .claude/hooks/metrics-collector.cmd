@echo off
REM Wrapper script for metrics-collector.ts
REM Collects execution metrics and detects patterns

cd /d "%~dp0"
call npx ts-node metrics-collector.ts
exit /b 0
