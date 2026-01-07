#!/usr/bin/env npx ts-node
/**
 * Session Recovery Hook
 *
 * Manages session recovery points and enables resumption of interrupted sessions.
 * Attached to Stop hook to save recovery state before session ends.
 *
 * Exit codes:
 * - 0: Continue with recovery info in stdout
 * - 2: Block to show recovery options (message in stderr)
 */

import * as fs from 'fs';
import * as path from 'path';
import { getSession } from './lib/state-utils.js';
import {
  createRecoveryPoint,
  getLatestRecoveryPoint,
  listRecoverableSessions,
  getRecoveryIndex
} from './lib/memory-utils.js';
import type { RecoveryPoint, SessionState } from './lib/types.js';

// =============================================================================
// Recovery Point Creation
// =============================================================================

interface RecoveryContext {
  active_tasks?: string[];
  pending_tasks?: string[];
  context_summary?: string;
  checkpoint_id?: string;
  trigger?: 'stop' | 'checkpoint' | 'error' | 'manual';
}

function createSessionRecoveryPoint(context: RecoveryContext): RecoveryPoint | null {
  const session = getSession();
  if (!session || session.status === 'completed') {
    return null;
  }

  const activeTasks = context.active_tasks || [];
  const pendingTasks = context.pending_tasks || [];
  const contextSummary = context.context_summary || generateContextSummary(session);

  return createRecoveryPoint(
    session,
    activeTasks,
    pendingTasks,
    contextSummary,
    context.checkpoint_id
  );
}

function generateContextSummary(session: SessionState): string {
  const parts: string[] = [];

  if (session.domains_used.length > 0) {
    parts.push(`Domains: ${session.domains_used.join(', ')}`);
  }

  parts.push(`Tasks completed: ${session.tasks_completed}`);

  if (session.tasks_failed > 0) {
    parts.push(`Tasks failed: ${session.tasks_failed}`);
  }

  if (session.decisions_made.length > 0) {
    const lastDecision = session.decisions_made[session.decisions_made.length - 1];
    parts.push(`Last decision: ${lastDecision.decision}`);
  }

  return parts.join(' | ');
}

// =============================================================================
// Recovery Listing
// =============================================================================

function formatRecoverableSessionsList(): string {
  const sessions = listRecoverableSessions();

  if (sessions.length === 0) {
    return 'No recoverable sessions found.';
  }

  const lines: string[] = [
    '',
    '═'.repeat(60),
    'RECOVERABLE SESSIONS',
    '═'.repeat(60),
    ''
  ];

  sessions.forEach((session, index) => {
    const date = new Date(session.last_activity);
    const timeAgo = getTimeAgo(date);

    lines.push(`[${index + 1}] Session: ${session.session_id}`);
    lines.push(`    Status: ${session.status} | Last activity: ${timeAgo}`);
    lines.push(`    Summary: ${session.summary || 'No summary available'}`);
    lines.push('');
  });

  lines.push('─'.repeat(60));
  lines.push('To resume a session, use: /recover <session_id>');
  lines.push('═'.repeat(60));
  lines.push('');

  return lines.join('\n');
}

function getTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
}

// =============================================================================
// Recovery Instructions Generation
// =============================================================================

function formatRecoveryInstructions(recovery: RecoveryPoint): string {
  const lines: string[] = [
    '',
    '═'.repeat(60),
    `SESSION RECOVERY: ${recovery.session_id}`,
    '═'.repeat(60),
    '',
    `Recovery Point: ${recovery.recovery_id}`,
    `Created: ${new Date(recovery.created_at).toLocaleString()}`,
    ''
  ];

  if (recovery.checkpoint_id) {
    lines.push(`From Checkpoint: ${recovery.checkpoint_id}`);
    lines.push('');
  }

  lines.push('STATE SNAPSHOT:');
  lines.push(`  Status: ${recovery.state_snapshot.session.status}`);
  lines.push(`  Domains: ${recovery.state_snapshot.session.domains_used.join(', ') || 'none'}`);
  lines.push(`  Tasks completed: ${recovery.state_snapshot.session.tasks_completed}`);
  lines.push('');

  if (recovery.state_snapshot.active_tasks.length > 0) {
    lines.push('ACTIVE TASKS (resume these):');
    recovery.state_snapshot.active_tasks.forEach(task => {
      lines.push(`  → ${task}`);
    });
    lines.push('');
  }

  if (recovery.state_snapshot.pending_tasks.length > 0) {
    lines.push('PENDING TASKS:');
    recovery.state_snapshot.pending_tasks.slice(0, 5).forEach(task => {
      lines.push(`  ○ ${task}`);
    });
    if (recovery.state_snapshot.pending_tasks.length > 5) {
      lines.push(`  ... and ${recovery.state_snapshot.pending_tasks.length - 5} more`);
    }
    lines.push('');
  }

  lines.push('CONTEXT:');
  lines.push(`  ${recovery.state_snapshot.context_summary}`);
  lines.push('');

  lines.push('─'.repeat(60));
  lines.push('RECOVERY INSTRUCTIONS:');
  lines.push(recovery.resume_instructions);
  lines.push('═'.repeat(60));
  lines.push('');

  return lines.join('\n');
}

// =============================================================================
// Main Handler
// =============================================================================

interface StopHookInput {
  session_id?: string;
  reason?: string;
  create_recovery?: boolean;
  show_recoverable?: boolean;
  recover_session_id?: string;
}

async function main(): Promise<void> {
  // Read input from stdin
  let input = '';
  try {
    input = fs.readFileSync(0, 'utf-8');
  } catch {
    // No stdin
  }

  let context: StopHookInput = {};
  try {
    if (input.trim()) {
      context = JSON.parse(input);
    }
  } catch {
    // Parse failed
  }

  // Check if user wants to see recoverable sessions
  if (context.show_recoverable) {
    console.log(formatRecoverableSessionsList());
    process.exit(0);
  }

  // Check if user wants to recover a specific session
  if (context.recover_session_id) {
    const recovery = getLatestRecoveryPoint(context.recover_session_id);
    if (recovery) {
      console.log(formatRecoveryInstructions(recovery));
    } else {
      console.error(`No recovery point found for session: ${context.recover_session_id}`);
    }
    process.exit(0);
  }

  // Default behavior: create recovery point on stop
  const session = getSession();

  if (session && session.status === 'active') {
    // Create recovery point before session ends
    const recovery = createSessionRecoveryPoint({
      trigger: 'stop',
      context_summary: context.reason || generateContextSummary(session)
    });

    if (recovery) {
      console.log(`[Session Recovery] Recovery point created: ${recovery.recovery_id}`);
      console.log(`[Session Recovery] To resume later: /recover ${session.session_id}`);
    }
  }

  // Check if there are other recoverable sessions to notify user
  const recoverableSessions = listRecoverableSessions();
  const otherSessions = recoverableSessions.filter(
    s => s.session_id !== session?.session_id
  );

  if (otherSessions.length > 0) {
    console.log(`[Session Recovery] ${otherSessions.length} other session(s) available for recovery.`);
    console.log('[Session Recovery] Use /recover to see all recoverable sessions.');
  }

  process.exit(0);
}

main().catch(err => {
  console.error(`Session recovery error: ${err}`);
  process.exit(0);
});
