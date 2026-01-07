#!/bin/bash
# Wrapper script for metrics-collector.ts
# Collects execution metrics and detects patterns

cd "$(dirname "$0")" || exit 0
npx ts-node metrics-collector.ts
exit 0
