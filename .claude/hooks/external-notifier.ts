#!/usr/bin/env npx ts-node
/**
 * External Notifier Hook
 *
 * Sends notifications to configured external webhooks when
 * significant events occur in the orchestrator.
 *
 * Attached to Stop hook to send session completion events.
 * Can also be called directly for custom event notifications.
 *
 * Exit codes:
 * - 0: Continue with notification summary in stdout
 */

import * as fs from 'fs';
import * as path from 'path';
import { getSession } from './lib/state-utils.js';
import {
  loadWebhooksFromSettings,
  broadcastEvent,
  listWebhooks,
  WebhookEventType,
  WebhookDelivery
} from './lib/webhook-utils.js';

// =============================================================================
// Configuration
// =============================================================================

const STATE_ROOT = path.join(process.cwd(), '.claude', 'orchestrator-state');

interface NotifierInput {
  event_type?: WebhookEventType;
  data?: Record<string, unknown>;
  session_id?: string;
}

// =============================================================================
// Event Data Builders
// =============================================================================

function buildSessionEndedData(): Record<string, unknown> {
  const session = getSession();

  if (!session) {
    return {
      message: 'Session ended (no active session data)'
    };
  }

  return {
    session_id: session.session_id,
    started_at: session.started_at,
    ended_at: new Date().toISOString(),
    status: session.status,
    model_tier: session.model_tier,
    tasks_completed: session.tasks_completed,
    tasks_failed: session.tasks_failed,
    domains_used: session.domains_used,
    questions_asked: session.questions_asked,
    checkpoints_hit: session.checkpoints_hit,
    token_estimate: session.token_estimate
  };
}

function buildTaskCompletedData(taskData?: Record<string, unknown>): Record<string, unknown> {
  const session = getSession();

  return {
    session_id: session?.session_id,
    task: taskData || {},
    timestamp: new Date().toISOString()
  };
}

function buildCheckpointData(checkpointData?: Record<string, unknown>): Record<string, unknown> {
  const session = getSession();

  return {
    session_id: session?.session_id,
    checkpoint: checkpointData || {},
    timestamp: new Date().toISOString()
  };
}

function buildPatternDetectedData(patternData?: Record<string, unknown>): Record<string, unknown> {
  return {
    pattern: patternData || {},
    timestamp: new Date().toISOString()
  };
}

function buildErrorData(errorData?: Record<string, unknown>): Record<string, unknown> {
  const session = getSession();

  return {
    session_id: session?.session_id,
    error: errorData || {},
    timestamp: new Date().toISOString()
  };
}

// =============================================================================
// Event Processing
// =============================================================================

async function processEvent(input: NotifierInput): Promise<WebhookDelivery[]> {
  const eventType = input.event_type || 'session.ended';
  let eventData: Record<string, unknown>;

  // Build event-specific data
  switch (eventType) {
    case 'session.ended':
      eventData = buildSessionEndedData();
      break;
    case 'session.started':
      eventData = input.data || { timestamp: new Date().toISOString() };
      break;
    case 'task.completed':
      eventData = buildTaskCompletedData(input.data);
      break;
    case 'task.failed':
      eventData = buildTaskCompletedData(input.data);
      break;
    case 'checkpoint.created':
    case 'checkpoint.approved':
    case 'checkpoint.rejected':
      eventData = buildCheckpointData(input.data);
      break;
    case 'pattern.detected':
      eventData = buildPatternDetectedData(input.data);
      break;
    case 'error.occurred':
      eventData = buildErrorData(input.data);
      break;
    default:
      eventData = input.data || {};
  }

  // Merge any additional data from input
  if (input.data) {
    eventData = { ...eventData, ...input.data };
  }

  // Get session ID
  const sessionId = input.session_id || getSession()?.session_id;

  // Broadcast to all subscribed webhooks
  return await broadcastEvent(eventType, eventData, sessionId);
}

// =============================================================================
// Output Formatting
// =============================================================================

function formatNotificationSummary(
  eventType: WebhookEventType,
  deliveries: WebhookDelivery[],
  webhookCount: number
): string {
  const lines: string[] = [];

  if (webhookCount === 0) {
    lines.push('[External Notifier] No webhooks configured');
    return lines.join('\n');
  }

  lines.push(`[External Notifier] Event: ${eventType}`);

  if (deliveries.length === 0) {
    lines.push('  No webhooks subscribed to this event');
    return lines.join('\n');
  }

  const delivered = deliveries.filter(d => d.status === 'delivered').length;
  const failed = deliveries.filter(d => d.status === 'failed').length;

  lines.push(`  Notifications sent: ${delivered}/${deliveries.length}`);

  if (failed > 0) {
    lines.push(`  Failed: ${failed}`);
    for (const delivery of deliveries.filter(d => d.status === 'failed')) {
      lines.push(`    - ${delivery.webhook_id}: ${delivery.error}`);
    }
  }

  return lines.join('\n');
}

// =============================================================================
// Main Handler
// =============================================================================

async function main(): Promise<void> {
  // Load webhooks from settings
  loadWebhooksFromSettings();

  // Read input from stdin
  let input = '';
  try {
    input = fs.readFileSync(0, 'utf-8');
  } catch {
    // No stdin
  }

  let notifierInput: NotifierInput = {};
  try {
    if (input.trim()) {
      notifierInput = JSON.parse(input);
    }
  } catch {
    // Parse failed, use defaults
  }

  // Check if there are any webhooks configured
  const webhooks = listWebhooks();
  const webhookCount = Object.keys(webhooks).length;

  // Default to session.ended event when run as Stop hook
  const eventType = notifierInput.event_type || 'session.ended';

  // Process the event
  const deliveries = await processEvent({
    ...notifierInput,
    event_type: eventType
  });

  // Output summary
  console.log(formatNotificationSummary(eventType, deliveries, webhookCount));

  process.exit(0);
}

main().catch(err => {
  console.error(`External notifier error: ${err}`);
  process.exit(0);
});
