@echo off
REM Checkpoint Handler Hook Wrapper for Windows
REM Executes the TypeScript checkpoint handler via ts-node

cd /d "%~dp0"
npx ts-node checkpoint-handler.ts
