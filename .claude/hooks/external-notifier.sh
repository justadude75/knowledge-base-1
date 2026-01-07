#!/bin/bash
# Wrapper script for external-notifier.ts
# Sends notifications to configured webhooks

cd "$(dirname "$0")" || exit 0
npx ts-node external-notifier.ts
exit 0
