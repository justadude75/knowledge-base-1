#!/bin/bash
# Checkpoint Handler Hook Wrapper
# Executes the TypeScript checkpoint handler via ts-node

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

npx ts-node checkpoint-handler.ts
