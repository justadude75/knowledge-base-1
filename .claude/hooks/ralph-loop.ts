#!/usr/bin/env npx ts-node
/**
 * Ralph Loop Executor
 *
 * Manages the Ralph Loop - a continuous improvement cycle that runs on each user prompt.
 * The loop is conceptual: when active, hooks trigger on each interaction to:
 * 1. Analyze the current task
 * 2. Provide contextual guidance
 * 3. Track iteration progress
 * 4. Enable autonomous learning
 *
 * Actions:
 * - start: Activate the Ralph Loop
 * - stop: Deactivate the Ralph Loop
 * - status: Check if the loop is active
 * - help: Display usage information
 */

import * as fs from 'fs';
import * as path from 'path';

// State directory
const STATE_DIR = path.join(process.cwd(), '.claude', 'orchestrator-state', 'ralph-loop');
const STATE_FILE = path.join(STATE_DIR, 'state.json');

// =============================================================================
// Types
// =============================================================================

interface RalphLoopState {
  active: boolean;
  started_at?: string;
  iteration_count: number;
  last_prompt?: string;
  last_updated?: string;
  session_id?: string;
  metadata?: Record<string, unknown>;
}

interface RalphLoopInput {
  action: 'start' | 'stop' | 'status' | 'help';
  prompt?: string;
  session_id?: string;
  metadata?: Record<string, unknown>;
}

interface RalphLoopOutput {
  status: 'active' | 'inactive' | 'error' | 'info';
  message: string;
  instructions?: string;
  state?: RalphLoopState;
}

// =============================================================================
// State Management
// =============================================================================

function ensureStateDir(): void {
  if (!fs.existsSync(STATE_DIR)) {
    fs.mkdirSync(STATE_DIR, { recursive: true });
  }
}

function loadState(): RalphLoopState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      return JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
    }
  } catch (err) {
    console.error(`[RalphLoop] Failed to load state: ${err}`);
  }

  // Return default state
  return {
    active: false,
    iteration_count: 0,
  };
}

function saveState(state: RalphLoopState): void {
  try {
    ensureStateDir();
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch (err) {
    console.error(`[RalphLoop] Failed to save state: ${err}`);
  }
}

function generateSessionId(): string {
  return `ralph_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

// =============================================================================
// Action Handlers
// =============================================================================

function handleStart(input: RalphLoopInput): RalphLoopOutput {
  const state = loadState();

  if (state.active) {
    return {
      status: 'active',
      message: 'Ralph Loop is already active.',
      state,
      instructions: `
## Ralph Loop Status

The Ralph Loop has been active since ${state.started_at}.
Current iteration: ${state.iteration_count}
Session ID: ${state.session_id}

The loop will continue to run on each user prompt, providing:
- Contextual analysis and guidance
- Progress tracking across iterations
- Autonomous learning and adaptation

Use 'stop' action to deactivate the loop.
`,
    };
  }

  // Activate the loop
  const newState: RalphLoopState = {
    active: true,
    started_at: new Date().toISOString(),
    iteration_count: 0,
    last_updated: new Date().toISOString(),
    session_id: input.session_id || generateSessionId(),
    metadata: input.metadata || {},
  };

  saveState(newState);

  return {
    status: 'active',
    message: 'Ralph Loop activated successfully.',
    state: newState,
    instructions: `
## Ralph Loop Activated

Session ID: ${newState.session_id}
Started at: ${newState.started_at}

The Ralph Loop is now active and will run on each user prompt. The loop provides:

### Capabilities
- Contextual task analysis on each interaction
- Iteration tracking and progress monitoring
- Autonomous learning from execution patterns
- Adaptive guidance based on session history

### How It Works
The loop is conceptual - it's activated by hooks that trigger on each prompt:
1. PrePrompt hooks analyze the task before execution
2. PostToolUse hooks track execution progress
3. Stop hooks finalize iteration data

### Managing the Loop
- Check status: Use 'status' action
- Stop the loop: Use 'stop' action
- View help: Use 'help' action

The loop will continue until explicitly stopped.
`,
  };
}

function handleStop(input: RalphLoopInput): RalphLoopOutput {
  const state = loadState();

  if (!state.active) {
    return {
      status: 'inactive',
      message: 'Ralph Loop is not currently active.',
      state,
      instructions: `
## Ralph Loop Status

The Ralph Loop is currently inactive.

Use 'start' action to activate the loop.
`,
    };
  }

  // Calculate session duration
  const startedAt = state.started_at ? new Date(state.started_at) : new Date();
  const duration = Date.now() - startedAt.getTime();
  const durationMinutes = Math.floor(duration / 60000);

  // Deactivate the loop
  const updatedState: RalphLoopState = {
    active: false,
    iteration_count: state.iteration_count,
    last_updated: new Date().toISOString(),
  };

  saveState(updatedState);

  return {
    status: 'inactive',
    message: 'Ralph Loop deactivated successfully.',
    state: updatedState,
    instructions: `
## Ralph Loop Deactivated

Session Summary:
- Session ID: ${state.session_id}
- Duration: ${durationMinutes} minutes
- Total iterations: ${state.iteration_count}
- Started at: ${state.started_at}
- Ended at: ${updatedState.last_updated}

The loop has been stopped and will no longer trigger on user prompts.

To reactivate, use 'start' action.
`,
  };
}

function handleStatus(input: RalphLoopInput): RalphLoopOutput {
  const state = loadState();

  if (!state.active) {
    return {
      status: 'inactive',
      message: 'Ralph Loop is not currently active.',
      state,
      instructions: `
## Ralph Loop Status

Status: Inactive
Last updated: ${state.last_updated || 'Never'}
Total iterations (all sessions): ${state.iteration_count}

To activate the Ralph Loop, use 'start' action.
`,
    };
  }

  // Calculate session duration
  const startedAt = state.started_at ? new Date(state.started_at) : new Date();
  const duration = Date.now() - startedAt.getTime();
  const durationMinutes = Math.floor(duration / 60000);

  return {
    status: 'active',
    message: 'Ralph Loop is currently active.',
    state,
    instructions: `
## Ralph Loop Status

Status: Active
Session ID: ${state.session_id}
Started at: ${state.started_at}
Duration: ${durationMinutes} minutes
Current iteration: ${state.iteration_count}
Last prompt: ${state.last_prompt ? state.last_prompt.slice(0, 100) + '...' : 'None'}

The loop is running and will trigger on each user prompt.

To deactivate, use 'stop' action.
`,
  };
}

function handleHelp(input: RalphLoopInput): RalphLoopOutput {
  const state = loadState();

  return {
    status: 'info',
    message: 'Ralph Loop help information.',
    state,
    instructions: `
## Ralph Loop - Continuous Improvement Engine

The Ralph Loop is a conceptual execution loop that enhances Claude's capabilities through continuous iteration and learning.

### Actions

**start**
Activates the Ralph Loop. Once active, the loop will trigger on each user prompt to:
- Analyze the current task context
- Provide adaptive guidance
- Track iteration progress
- Enable autonomous learning

**stop**
Deactivates the Ralph Loop and provides a session summary including:
- Session duration
- Total iterations completed
- Execution metrics

**status**
Checks the current state of the Ralph Loop:
- Active/Inactive status
- Session information (if active)
- Iteration count

**help**
Displays this help information.

### How It Works

The Ralph Loop is not a traditional code loop. Instead, it's a state flag that:
1. Enables hook-based triggers on each user interaction
2. Maintains session state across prompts
3. Tracks iteration progress and execution patterns
4. Provides contextual guidance based on accumulated data

When active, hooks integrate with:
- PrePrompt: Analyze task before execution
- PostToolUse: Track execution progress
- Stop: Finalize iteration data

### Usage

Start the loop:
\`\`\`json
{
  "action": "start",
  "metadata": {
    "project": "my-project",
    "mode": "development"
  }
}
\`\`\`

Check status:
\`\`\`json
{
  "action": "status"
}
\`\`\`

Stop the loop:
\`\`\`json
{
  "action": "stop"
}
\`\`\`

### State File

State is persisted at:
${STATE_FILE}

The state file tracks:
- Active/inactive status
- Session ID and metadata
- Iteration count
- Timestamps

### Integration

The Ralph Loop integrates with:
- Execution tracker for session monitoring
- Swarm coordinator for multi-agent orchestration
- Domain router for task classification
- Quality gates for continuous validation

Current status: ${state.active ? 'Active' : 'Inactive'}
`,
  };
}

// =============================================================================
// Main Handler
// =============================================================================

async function main(): Promise<void> {
  // Read input from stdin
  let inputStr = '';
  try {
    inputStr = fs.readFileSync(0, 'utf-8');
  } catch {
    // No stdin - provide help by default
  }

  let input: RalphLoopInput;
  try {
    input = JSON.parse(inputStr || '{"action": "help"}');
  } catch {
    console.error(JSON.stringify({
      status: 'error',
      message: 'Invalid JSON input. Expected format: {"action": "start|stop|status|help"}',
    }));
    process.exit(1);
  }

  let output: RalphLoopOutput;

  switch (input.action) {
    case 'start':
      output = handleStart(input);
      break;

    case 'stop':
      output = handleStop(input);
      break;

    case 'status':
      output = handleStatus(input);
      break;

    case 'help':
      output = handleHelp(input);
      break;

    default:
      output = {
        status: 'error',
        message: `Unknown action: ${input.action}. Valid actions: start, stop, status, help`,
        instructions: 'Use action "help" for usage information.',
      };
  }

  console.log(JSON.stringify(output, null, 2));
}

// =============================================================================
// Run
// =============================================================================

main().catch(err => {
  console.error(JSON.stringify({
    status: 'error',
    message: `Ralph Loop executor error: ${err.message}`,
  }));
  process.exit(1);
});
