#!/usr/bin/env npx ts-node
/**
 * Checkpoint Handler Hook
 *
 * Detects when checkpoints should be triggered and manages the approval workflow.
 * This hook can be attached to PostToolUse to track state changes.
 *
 * Exit codes:
 * - 0: Continue execution
 * - 2: Block and request user input (message in stderr)
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  createCheckpoint,
  getSession,
  updateSession,
  getActiveCheckpoints
} from './lib/state-utils.js';
import type { CheckpointType, CheckpointData } from './lib/types.js';

// =============================================================================
// Configuration
// =============================================================================

interface CheckpointConfig {
  task_boundary: 'always' | 'complex_only' | 'never';
  phase_transition: 'always' | 'complex_only' | 'never';
  destructive_action: 'always' | 'never';
  external_call: 'always' | 'first_time' | 'never';
  cost_threshold: {
    enabled: boolean;
    token_limit: number;
    cost_limit_usd: number;
  };
  confidence_threshold: {
    enabled: boolean;
    threshold: number;
  };
}

const DEFAULT_CONFIG: CheckpointConfig = {
  task_boundary: 'complex_only',
  phase_transition: 'always',
  destructive_action: 'always',
  external_call: 'first_time',
  cost_threshold: {
    enabled: true,
    token_limit: 100000,
    cost_limit_usd: 5.0
  },
  confidence_threshold: {
    enabled: true,
    threshold: 0.5
  }
};

// =============================================================================
// Checkpoint Detection
// =============================================================================

interface CheckpointContext {
  tool_name?: string;
  tool_args?: Record<string, unknown>;
  files_modified?: string[];
  current_task?: string;
  completed_tasks?: string[];
  pending_tasks?: string[];
  confidence?: number;
  token_usage?: number;
}

function loadConfig(): CheckpointConfig {
  try {
    const settingsPath = path.join(process.cwd(), '.claude', 'settings.json');
    if (fs.existsSync(settingsPath)) {
      const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
      return { ...DEFAULT_CONFIG, ...settings.orchestrator?.checkpoints };
    }
  } catch {
    // Use defaults
  }
  return DEFAULT_CONFIG;
}

function shouldCheckpoint(
  type: CheckpointType,
  context: CheckpointContext,
  config: CheckpointConfig
): boolean {
  switch (type) {
    case 'task_boundary':
      if (config.task_boundary === 'never') return false;
      if (config.task_boundary === 'always') return true;
      // complex_only: check if multiple tasks or files
      return (context.completed_tasks?.length ?? 0) >= 3 ||
             (context.files_modified?.length ?? 0) >= 5;

    case 'phase_transition':
      return config.phase_transition !== 'never';

    case 'destructive_action':
      return config.destructive_action === 'always';

    case 'external_call':
      if (config.external_call === 'never') return false;
      if (config.external_call === 'always') return true;
      // first_time: would need to track in session (simplified for now)
      return true;

    case 'cost_threshold':
      if (!config.cost_threshold.enabled) return false;
      return (context.token_usage ?? 0) >= config.cost_threshold.token_limit * 0.8;

    case 'confidence_threshold':
      if (!config.confidence_threshold.enabled) return false;
      return (context.confidence ?? 1.0) < config.confidence_threshold.threshold;

    default:
      return false;
  }
}

function detectCheckpointType(context: CheckpointContext): CheckpointType | null {
  const toolName = context.tool_name?.toLowerCase() ?? '';

  // Destructive actions
  const destructivePatterns = ['delete', 'remove', 'drop', 'truncate', 'reset'];
  if (destructivePatterns.some(p => toolName.includes(p))) {
    return 'destructive_action';
  }

  // External calls
  const externalPatterns = ['fetch', 'request', 'api', 'webhook', 'http'];
  if (externalPatterns.some(p => toolName.includes(p))) {
    return 'external_call';
  }

  // Cost threshold
  if ((context.token_usage ?? 0) > 80000) {
    return 'cost_threshold';
  }

  // Confidence threshold
  if ((context.confidence ?? 1.0) < 0.5) {
    return 'confidence_threshold';
  }

  return null;
}

// =============================================================================
// Checkpoint Creation
// =============================================================================

function formatCheckpointMessage(checkpoint: CheckpointData): string {
  const lines: string[] = [];

  lines.push(`\n${'='.repeat(60)}`);
  lines.push(`CHECKPOINT: ${checkpoint.type.replace(/_/g, ' ').toUpperCase()}`);
  lines.push(`${'='.repeat(60)}\n`);

  lines.push(checkpoint.pending_approval.description);
  lines.push('');

  if (checkpoint.state_snapshot.completed_tasks.length > 0) {
    lines.push('Completed:');
    checkpoint.state_snapshot.completed_tasks.forEach(t => lines.push(`  - ${t}`));
    lines.push('');
  }

  if (checkpoint.state_snapshot.pending_tasks.length > 0) {
    lines.push('Pending:');
    checkpoint.state_snapshot.pending_tasks.forEach(t => lines.push(`  - ${t}`));
    lines.push('');
  }

  if (checkpoint.state_snapshot.files_modified.length > 0) {
    lines.push(`Files modified: ${checkpoint.state_snapshot.files_modified.length}`);
    lines.push('');
  }

  lines.push('Options:');
  checkpoint.pending_approval.options.forEach((opt, i) => {
    const rec = opt.label === checkpoint.pending_approval.recommended ? ' (Recommended)' : '';
    lines.push(`  [${i + 1}] ${opt.label}${rec}`);
    if (opt.description) {
      lines.push(`      ${opt.description}`);
    }
  });

  lines.push('');
  lines.push(`Checkpoint ID: ${checkpoint.checkpoint_id}`);
  lines.push(`${'='.repeat(60)}\n`);

  return lines.join('\n');
}

function triggerCheckpoint(
  type: CheckpointType,
  context: CheckpointContext
): CheckpointData {
  const descriptions: Record<CheckpointType, string> = {
    task_boundary: 'Task boundary reached. Review progress before continuing.',
    phase_transition: 'Moving to next phase. Confirm before proceeding.',
    destructive_action: 'Destructive action detected. Explicit approval required.',
    external_call: 'External API call requested. Authorize before proceeding.',
    cost_threshold: 'Approaching token/cost limit. Review budget.',
    confidence_threshold: 'Low confidence on current approach. Guidance needed.'
  };

  const checkpoint = createCheckpoint(
    type,
    {
      completed_tasks: context.completed_tasks ?? [],
      pending_tasks: context.pending_tasks ?? [],
      in_progress_tasks: context.current_task ? [context.current_task] : [],
      context_summary: `Checkpoint triggered: ${type}`,
      files_modified: context.files_modified ?? [],
      token_usage: context.token_usage ?? 0
    },
    {
      description: descriptions[type],
      impact: 'Execution will pause until approval is received.',
      options: [
        { label: 'Continue', action: 'continue', description: 'Proceed with current plan' },
        { label: 'Modify', action: 'modify', description: 'Adjust approach before continuing' },
        { label: 'Stop', action: 'stop', description: 'Halt execution here' }
      ],
      recommended: 'Continue'
    },
    {
      next_task_id: context.pending_tasks?.[0] ?? '',
      required_files: context.files_modified ?? []
    }
  );

  return checkpoint;
}

// =============================================================================
// Main Handler
// =============================================================================

async function main(): Promise<void> {
  // Read input from stdin (hook input)
  let input = '';
  try {
    input = fs.readFileSync(0, 'utf-8');
  } catch {
    // No stdin, use empty context
  }

  let context: CheckpointContext = {};
  try {
    if (input.trim()) {
      const parsed = JSON.parse(input);
      context = {
        tool_name: parsed.tool_name,
        tool_args: parsed.tool_args,
        files_modified: parsed.files_modified,
        current_task: parsed.current_task,
        completed_tasks: parsed.completed_tasks,
        pending_tasks: parsed.pending_tasks,
        confidence: parsed.confidence,
        token_usage: parsed.token_usage
      };
    }
  } catch {
    // Parse failed, use empty context
  }

  const config = loadConfig();

  // Check for any active checkpoints first
  const activeCheckpoints = getActiveCheckpoints();
  if (activeCheckpoints.length > 0) {
    const active = activeCheckpoints[0];
    console.error(formatCheckpointMessage(active));
    process.exit(2); // Block until resolved
  }

  // Detect if checkpoint needed
  const detectedType = detectCheckpointType(context);

  if (detectedType && shouldCheckpoint(detectedType, context, config)) {
    const checkpoint = triggerCheckpoint(detectedType, context);
    console.error(formatCheckpointMessage(checkpoint));
    process.exit(2); // Block for approval
  }

  // No checkpoint needed, continue
  process.exit(0);
}

main().catch(err => {
  console.error(`Checkpoint handler error: ${err}`);
  process.exit(0); // Don't block on errors
});
