#!/bin/bash
# Session Recovery Hook Wrapper
# Executes the TypeScript session recovery via ts-node

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

npx ts-node session-recovery.ts
