@echo off
REM Session Recovery Hook Wrapper for Windows
REM Executes the TypeScript session recovery via ts-node

cd /d "%~dp0"
npx ts-node session-recovery.ts
