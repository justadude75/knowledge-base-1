#!/bin/bash
# Domain Router Hook Wrapper
# Executes the TypeScript domain router via ts-node

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

npx ts-node domain-router.ts
