#!/usr/bin/env npx ts-node
/**
 * Execution Tracker Hook
 *
 * Lightweight, non-blocking hook that records executions for the self-improvement engine.
 * Runs on PostToolUse and Stop events to collect execution data.
 *
 * Key design principles:
 * - NEVER blocks (always exits 0)
 * - Minimal overhead (async writes, no synchronous waits)
 * - Graceful degradation (errors logged but don't interrupt)
 */

import * as fs from 'fs';
import * as path from 'path';

// State directory
const STATE_DIR = path.join(process.cwd(), '.claude', 'state', 'executions');
const SESSION_FILE = path.join(STATE_DIR, 'current-session.json');

// =============================================================================
// Types
// =============================================================================

interface SessionState {
  session_id: string;
  started_at: string;
  task_description: string;
  domain: string;
  tool_calls: ToolCall[];
  files_touched: string[];
  errors: string[];
  tokens_used: number;
}

interface ToolCall {
  tool_name: string;
  timestamp: string;
  duration_ms?: number;
  success: boolean;
  error?: string;
}

interface HookInput {
  hook_type: 'PostToolUse' | 'Stop' | 'UserPromptSubmit';
  tool_name?: string;
  tool_args?: Record<string, unknown>;
  tool_output?: string;
  tool_error?: string;
  duration_ms?: number;
  session_id?: string;
  prompt?: string;
}

// =============================================================================
// Session Management
// =============================================================================

function ensureStateDir(): void {
  if (!fs.existsSync(STATE_DIR)) {
    fs.mkdirSync(STATE_DIR, { recursive: true });
  }
}

function generateSessionId(): string {
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function loadSession(): SessionState | null {
  try {
    if (fs.existsSync(SESSION_FILE)) {
      return JSON.parse(fs.readFileSync(SESSION_FILE, 'utf-8'));
    }
  } catch {
    // Ignore errors
  }
  return null;
}

function saveSession(session: SessionState): void {
  try {
    ensureStateDir();
    fs.writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2));
  } catch (err) {
    console.error(`[ExecutionTracker] Failed to save session: ${err}`);
  }
}

function startSession(taskDescription: string, domain: string): SessionState {
  const session: SessionState = {
    session_id: generateSessionId(),
    started_at: new Date().toISOString(),
    task_description: taskDescription,
    domain: domain,
    tool_calls: [],
    files_touched: [],
    errors: [],
    tokens_used: 0,
  };
  saveSession(session);
  return session;
}

// =============================================================================
// Event Handlers
// =============================================================================

function handlePostToolUse(input: HookInput): void {
  let session = loadSession();

  // Start session if none exists
  if (!session) {
    session = startSession('Unknown task', 'general');
  }

  const toolCall: ToolCall = {
    tool_name: input.tool_name || 'unknown',
    timestamp: new Date().toISOString(),
    duration_ms: input.duration_ms,
    success: !input.tool_error,
    error: input.tool_error,
  };

  session.tool_calls.push(toolCall);

  // Track files touched
  if (input.tool_args) {
    const filePath = input.tool_args.file_path || input.tool_args.path;
    if (typeof filePath === 'string' && !session.files_touched.includes(filePath)) {
      session.files_touched.push(filePath);
    }
  }

  // Track errors
  if (input.tool_error && !session.errors.includes(input.tool_error)) {
    session.errors.push(input.tool_error.slice(0, 200));
  }

  saveSession(session);
}

function handleStop(input: HookInput): void {
  const session = loadSession();
  if (!session) return;

  // Finalize and save execution record
  const record = {
    execution_id: `exec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    session_id: session.session_id,
    timestamp: session.started_at,
    completed_at: new Date().toISOString(),
    duration_ms: Date.now() - new Date(session.started_at).getTime(),
    task_description: session.task_description,
    domain: session.domain,
    tool_calls: session.tool_calls.length,
    tools_used: aggregateToolCalls(session.tool_calls),
    files_touched: session.files_touched,
    errors: session.errors,
    success: session.errors.length === 0,
    quality_score: calculateQualityScore(session),
  };

  // Save to date-partitioned directory
  const dateKey = new Date().toISOString().split('T')[0];
  const dateDir = path.join(STATE_DIR, dateKey);

  try {
    if (!fs.existsSync(dateDir)) {
      fs.mkdirSync(dateDir, { recursive: true });
    }
    fs.writeFileSync(
      path.join(dateDir, `${record.execution_id}.json`),
      JSON.stringify(record, null, 2)
    );
    console.error(`[ExecutionTracker] Saved execution: ${record.execution_id}`);
  } catch (err) {
    console.error(`[ExecutionTracker] Failed to save execution: ${err}`);
  }

  // Clear session
  try {
    fs.unlinkSync(SESSION_FILE);
  } catch {
    // Ignore
  }
}

function handleUserPromptSubmit(input: HookInput): void {
  // Start a new session with the user's prompt
  const domain = detectDomain(input.prompt || '');
  startSession(input.prompt?.slice(0, 200) || 'User task', domain);
}

// =============================================================================
// Helpers
// =============================================================================

function aggregateToolCalls(calls: ToolCall[]): Record<string, { count: number; success_rate: number }> {
  const agg: Record<string, { count: number; successes: number }> = {};

  for (const call of calls) {
    if (!agg[call.tool_name]) {
      agg[call.tool_name] = { count: 0, successes: 0 };
    }
    agg[call.tool_name].count++;
    if (call.success) agg[call.tool_name].successes++;
  }

  const result: Record<string, { count: number; success_rate: number }> = {};
  for (const [name, data] of Object.entries(agg)) {
    result[name] = {
      count: data.count,
      success_rate: data.count > 0 ? data.successes / data.count : 0,
    };
  }
  return result;
}

function calculateQualityScore(session: SessionState): number {
  // Simple heuristic: fewer errors and more tools used = higher quality
  const errorPenalty = Math.min(session.errors.length * 0.1, 0.5);
  const toolBonus = Math.min(session.tool_calls.length * 0.01, 0.3);
  return Math.max(0, Math.min(1, 0.7 + toolBonus - errorPenalty));
}

function detectDomain(prompt: string): string {
  const lower = prompt.toLowerCase();
  if (lower.includes('test') || lower.includes('verify')) return 'testing';
  if (lower.includes('document') || lower.includes('readme')) return 'documentation';
  if (lower.includes('fix') || lower.includes('bug')) return 'software-dev';
  if (lower.includes('search') || lower.includes('find') || lower.includes('explore')) return 'research';
  if (lower.includes('deploy') || lower.includes('docker')) return 'devops';
  if (lower.includes('review') || lower.includes('audit')) return 'code-review';
  return 'general';
}

// =============================================================================
// Main
// =============================================================================

async function main(): Promise<void> {
  let input: HookInput = { hook_type: 'PostToolUse' };

  try {
    const stdin = fs.readFileSync(0, 'utf-8');
    if (stdin.trim()) {
      input = JSON.parse(stdin);
    }
  } catch {
    // Use defaults
  }

  // Determine hook type from environment or input
  const hookType = process.env.CLAUDE_HOOK_TYPE || input.hook_type || 'PostToolUse';

  switch (hookType) {
    case 'PostToolUse':
      handlePostToolUse(input);
      break;
    case 'Stop':
      handleStop(input);
      break;
    case 'UserPromptSubmit':
      handleUserPromptSubmit(input);
      break;
  }

  // NEVER block - always exit 0
  process.exit(0);
}

main().catch(err => {
  console.error(`[ExecutionTracker] Error: ${err}`);
  process.exit(0); // Still don't block
});
