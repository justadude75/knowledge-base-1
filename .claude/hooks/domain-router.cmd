@echo off
REM Domain Router Hook Wrapper for Windows
REM Executes the TypeScript domain router via ts-node

cd /d "%~dp0"
npx ts-node domain-router.ts
