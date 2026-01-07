# Checkpoint Protocol Reference

Human-in-loop approval patterns for autonomous orchestration.

---

## Overview

Checkpoints pause autonomous execution to request human approval. They ensure:
- User maintains control over significant decisions
- Destructive actions require explicit consent
- Long-running tasks have visibility points
- Costly operations get budget approval

---

## Checkpoint Types

### 1. Task Boundary (`task_boundary`)

**When:** Between major task completions

**Purpose:** Summarize progress, confirm continuation

**Example:**
```
CHECKPOINT: Task Boundary

Completed:
- Analyzed existing auth module
- Identified 3 security issues
- Drafted fix for SQL injection vulnerability

Next:
- Implement fixes for remaining 2 issues
- Add input validation tests
- Update documentation

Continue with the remaining work?
[Continue] [Modify Plan] [Stop Here]
```

### 2. Phase Transition (`phase_transition`)

**When:** Moving to a new workflow phase

**Purpose:** Confirm phase completion, approve next phase

**Example:**
```
CHECKPOINT: Phase Transition

Phase Completed: Research & Analysis
- Explored codebase structure
- Identified integration points
- Documented current patterns

Entering: Implementation Phase
- Will modify 5 files
- Estimated: 15-20 minutes
- Model: Sonnet workers

Proceed to implementation?
[Proceed] [More Research] [Different Approach]
```

### 3. Destructive Action (`destructive_action`)

**When:** File deletions, database changes, irreversible operations

**Purpose:** Explicit consent for destructive operations

**Example:**
```
CHECKPOINT: Destructive Action

Action: Delete deprecated files

Files to delete (12):
- src/legacy/old-auth.ts
- src/legacy/deprecated-utils.ts
- src/legacy/unused-component.tsx
... (9 more)

This action cannot be undone (without git recovery).

Proceed with deletion?
[Delete All] [Review List] [Cancel]
```

### 4. External Call (`external_call`)

**When:** API calls, webhooks, external service interactions

**Purpose:** Authorize external communication

**Example:**
```
CHECKPOINT: External Call

Action: Call GitHub API

Purpose: Create pull request
Endpoint: POST /repos/{owner}/{repo}/pulls
Data: PR with 3 file changes

Authorize this API call?
[Authorize] [Review Details] [Cancel]
```

### 5. Cost Threshold (`cost_threshold`)

**When:** Token/API cost limit approached

**Purpose:** Get budget approval before continuing

**Example:**
```
CHECKPOINT: Cost Threshold

Current Usage:
- Tokens: ~85,000 (approaching 100k limit)
- Estimated cost: $2.50
- Remaining work: 3 subtasks

Options:
[Increase Limit] [Optimize & Continue] [Stop & Save Progress]
```

### 6. Confidence Threshold (`confidence_threshold`)

**When:** Low confidence on significant decision

**Purpose:** Get human guidance on uncertain choices

**Example:**
```
CHECKPOINT: Low Confidence Decision

Decision: Database migration strategy

Options considered:
1. In-place migration (faster, riskier)
2. Blue-green deployment (safer, more complex)
3. Gradual rollout (slowest, most controlled)

My confidence: 45% (leaning toward option 2)

Which approach should we use?
[Option 1] [Option 2] [Option 3] [Explain More]
```

---

## Checkpoint Data Structure

```typescript
interface Checkpoint {
  id: string;                    // Unique checkpoint ID
  type: CheckpointType;
  timestamp: string;             // ISO timestamp
  session_id: string;

  // State at checkpoint
  state_snapshot: {
    completed_tasks: string[];
    in_progress_tasks: string[];
    pending_tasks: string[];
    context_summary: string;     // Brief description of current state
    files_modified: string[];
    token_usage: number;
  };

  // What's being requested
  pending_approval: {
    description: string;
    impact: string;              // What happens if approved
    alternatives: string[];      // Other options
    recommended: string;         // Orchestrator's recommendation
    options: CheckpointOption[];
  };

  // For resumption
  resume_context: {
    next_task_id: string;
    required_files: string[];
    worker_prompts: string[];
  };
}

interface CheckpointOption {
  label: string;
  action: 'continue' | 'modify' | 'stop' | 'custom';
  description?: string;
}
```

---

## Implementation via AskUserQuestion

Checkpoints use the `AskUserQuestion` tool:

```typescript
// Example checkpoint implementation
function createCheckpoint(type: CheckpointType, context: CheckpointContext) {
  // Save state snapshot
  const snapshot = captureStateSnapshot();
  saveCheckpoint(snapshot);

  // Present to user
  return {
    tool: 'AskUserQuestion',
    questions: [{
      question: formatCheckpointQuestion(type, context),
      header: type.replace('_', ' '),
      options: getCheckpointOptions(type),
      multiSelect: false
    }]
  };
}
```

---

## Checkpoint Triggers

### Automatic Triggers

| Condition | Checkpoint Type |
|-----------|-----------------|
| Task marked complete | `task_boundary` |
| Domain switch | `phase_transition` |
| File deletion detected | `destructive_action` |
| External API call | `external_call` |
| Token usage > 80% budget | `cost_threshold` |
| Confidence < 0.5 on decision | `confidence_threshold` |

### Manual Triggers

Users can request checkpoints:
- "Check with me before proceeding"
- "Pause after the analysis phase"
- "Don't delete anything without asking"

---

## Checkpoint Configuration

Users can configure checkpoint behavior:

```json
{
  "checkpoints": {
    "task_boundary": "complex_only",
    "phase_transition": "always",
    "destructive_action": "always",
    "external_call": "first_time",
    "cost_threshold": {
      "enabled": true,
      "token_limit": 100000,
      "cost_limit_usd": 5.00
    },
    "confidence_threshold": {
      "enabled": true,
      "threshold": 0.5
    }
  }
}
```

**Options:**
- `always` - Always checkpoint
- `never` - Never checkpoint (not recommended for destructive)
- `complex_only` - Only for complex/multi-step tasks
- `first_time` - Only first occurrence per type

---

## State Persistence

Checkpoint state is saved to:
`.claude/orchestrator-state/checkpoints/`

```
checkpoints/
├── active/
│   └── ckpt_20260105_001.json    # Currently pending
└── history/
    ├── ckpt_20260105_000.json    # Completed
    └── ...
```

This enables:
- Resume after session interruption
- Audit trail of approvals
- Learning from checkpoint patterns

---

## Resumption Protocol

When resuming from checkpoint:

1. Load checkpoint state from file
2. Restore context (files, task graph, progress)
3. Present brief summary of where we left off
4. Continue from next pending task

```typescript
async function resumeFromCheckpoint(checkpointId: string) {
  const checkpoint = loadCheckpoint(checkpointId);

  // Restore context
  restoreTaskGraph(checkpoint.state_snapshot);

  // Brief user on status
  const summary = `
    Resuming from checkpoint: ${checkpoint.type}
    Completed: ${checkpoint.state_snapshot.completed_tasks.length} tasks
    Remaining: ${checkpoint.state_snapshot.pending_tasks.length} tasks
  `;

  // Continue execution
  return executeFromTask(checkpoint.resume_context.next_task_id);
}
```

---

## Best Practices

### Do:
- Provide clear, actionable options
- Include context for the decision
- Save state before checkpointing
- Make "safe" option the default

### Don't:
- Checkpoint too frequently (approval fatigue)
- Hide important information
- Make resumption difficult
- Lose progress on cancellation

---

*Checkpoints balance autonomy with human oversight. Use them wisely.*
