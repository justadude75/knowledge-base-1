# Swarm Enhancement Analysis: Addressing Performance & Context Issues

**Analysis Date:** 2026-01-06
**Issues Identified:**
1. Slow parallel task completion
2. No questioning by orchestrator/workers
3. "Prompt too long" context overflow

---

## Issue 1: Parallelization Performance

### Current Bottlenecks

```
Current Flow (Sequential despite "parallel" intent):
┌─────────────────────────────────────────────────────────────────────────┐
│ 1. Init swarm       → 2. Decompose      → 3. Get ready units           │
│                                              ↓                          │
│ 4. Claude spawns Task tool (Agent 1)                                   │
│    ↓ Wait for completion                                               │
│ 5. Claude spawns Task tool (Agent 2)                                   │
│    ↓ Wait for completion                                               │
│ 6. Repeat for each agent...                                            │
│                                              ↓                          │
│ 7. Report results   → 8. Synthesize                                    │
└─────────────────────────────────────────────────────────────────────────┘

Time: O(n) where n = number of workers (serial execution)
```

### Root Causes

| Cause | Impact | Severity |
|-------|--------|----------|
| Task tool is inherently sequential | Each agent waits for prior | High |
| Background agents require polling | TaskOutput blocks until done | Medium |
| Large prompts passed to each worker | Setup overhead per worker | Medium |
| No true concurrent execution | Context switching overhead | High |

### Proposed Solutions

#### Solution 1A: Background Agent Batching (Immediate)

Use `run_in_background: true` for ALL workers, then batch-poll:

```typescript
// Current (serial)
for (const unit of readyUnits) {
  const result = await spawnAgent(unit);  // Blocks
  results.push(result);
}

// Proposed (parallel)
const agentIds = [];
for (const unit of readyUnits) {
  const id = spawnAgentBackground(unit);  // Non-blocking
  agentIds.push(id);
}
// Poll all at once
const results = await Promise.all(agentIds.map(pollResult));
```

**Implementation:** Update SKILL.md to instruct Claude to spawn all workers with `run_in_background: true`, then use `TaskOutput` with `block: false` to poll.

#### Solution 1B: Worker Pool Architecture (Medium-term)

Pre-warm agent contexts to reduce spawn overhead:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         Worker Pool (Pre-warmed)                        │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐          │
│  │ Worker 1│ │ Worker 2│ │ Worker 3│ │ Worker 4│ │ Worker 5│          │
│  │ (idle)  │ │ (idle)  │ │ (idle)  │ │ (idle)  │ │ (idle)  │          │
│  └────┬────┘ └────┬────┘ └────┬────┘ └────┬────┘ └────┬────┘          │
│       │          │          │          │          │                    │
│       └──────────┴──────────┴──────────┴──────────┘                    │
│                             ↓                                           │
│                    Task Queue (Redis)                                   │
│                             ↓                                           │
│                    Results Aggregator                                   │
└─────────────────────────────────────────────────────────────────────────┘
```

**Not currently possible** with Claude Code Task tool architecture.

#### Solution 1C: Chunked Decomposition (Immediate)

Reduce total workers by smarter task grouping:

```typescript
// Instead of 10 granular tasks:
["Fix file A", "Fix file B", "Fix file C", ...]

// Group into 3 composite tasks:
["Fix files A-C (batch 1)", "Fix files D-F (batch 2)", "Fix files G-J (batch 3)"]
```

**Tradeoff:** Less granular progress tracking, but 3x faster completion.

---

## Issue 2: No Questioning by Orchestrator

### Current Behavior

Workers are explicitly told NOT to ask questions:

```typescript
// swarm-coordinator.ts:421-431
private getDefaultPreamble(): string {
  return `CONTEXT: You are a WORKER agent, not an orchestrator.
RULES:
- ...
- If blocked, report the blocker - do not ask questions  // <-- HERE

TASK:`;
}
```

### Why This Is Problematic

| Scenario | Current Behavior | Ideal Behavior |
|----------|-----------------|----------------|
| Ambiguous task | Worker guesses or fails | Ask clarifying question |
| Missing context | Worker hallucinates | Request needed info |
| Multiple valid approaches | Worker picks arbitrarily | Present options |
| Risk detected | Worker proceeds | Flag for approval |

### Proposed Solutions

#### Solution 2A: Pre-Flight Validation Phase (Immediate)

Add a validation step BEFORE decomposition:

```
┌──────────────────────────────────────────────────────────────────┐
│                    Enhanced Swarm Flow                            │
│                                                                   │
│  1. Init → 2. VALIDATE → 3. Decompose → 4. Execute → 5. Synthesize│
│                 ↓                                                 │
│         Check for:                                                │
│         - Ambiguous requirements                                  │
│         - Missing file references                                 │
│         - Conflicting instructions                                │
│         - Risk indicators                                         │
│                 ↓                                                 │
│         If issues found:                                          │
│         - Generate clarifying questions                           │
│         - Pause for user response                                 │
│         - Resume with clarifications                              │
└──────────────────────────────────────────────────────────────────┘
```

```typescript
// New action: 'validate'
interface ValidationResult {
  ready: boolean;
  questions?: Array<{
    question: string;
    context: string;
    options?: string[];
  }>;
  risks?: Array<{
    description: string;
    severity: 'low' | 'medium' | 'high';
  }>;
}
```

#### Solution 2B: Worker Escalation Protocol (Medium-term)

Allow workers to escalate WITHOUT blocking:

```typescript
// Updated worker preamble
const WORKER_PREAMBLE_V2 = `
CONTEXT: You are a WORKER agent.
RULES:
- Complete your assigned task
- If you encounter a blocker:
  1. Document the blocker clearly
  2. Attempt a reasonable default approach
  3. Flag the assumption in your output
- If multiple valid approaches exist:
  1. Choose the most conservative option
  2. Document alternatives in output
- NEVER ask questions mid-execution (async not supported)

OUTPUT FORMAT:
{
  "completed": true/false,
  "output": "...",
  "assumptions_made": ["...", "..."],
  "alternatives_considered": ["...", "..."],
  "blockers_encountered": ["...", "..."]
}
`;
```

#### Solution 2C: Orchestrator Intelligence (Immediate)

Make the orchestrator (Claude) smarter about pre-checking:

```markdown
<!-- Updated SKILL.md for /swarm -->

## Before Decomposing

ALWAYS check for:
1. Are all referenced files/paths valid?
2. Is the scope clearly defined?
3. Are there any ambiguous requirements?
4. Do I need user input before proceeding?

If ANY of these are unclear, use AskUserQuestion BEFORE decomposing.
```

---

## Issue 3: "Prompt Too Long" Context Overflow

### Current Problem

```
Context Accumulation:
┌─────────────────────────────────────────────────────────────────┐
│ Initial prompt                           ~2,000 tokens          │
│ + System instructions                    ~3,000 tokens          │
│ + Swarm init response                    ~1,000 tokens          │
│ + Decompose response                     ~2,000 tokens          │
│ + Worker 1 output                        ~5,000 tokens          │
│ + Worker 2 output                        ~5,000 tokens          │
│ + Worker 3 output                        ~5,000 tokens          │
│ + Worker 4 output                        ~5,000 tokens          │
│ + Worker 5 output                        ~5,000 tokens          │
│ ─────────────────────────────────────────────────────           │
│ TOTAL                                    ~33,000 tokens         │
│                                                                  │
│ Context limit approaching! 🚨                                   │
└─────────────────────────────────────────────────────────────────┘
```

### Root Causes

| Cause | Contribution |
|-------|--------------|
| Full worker outputs kept in context | 60% |
| Verbose task configs returned | 15% |
| Repeated instructions in each response | 15% |
| No summarization between phases | 10% |

### Proposed Solutions

#### Solution 3A: Output Compression (Immediate)

Compress worker outputs before adding to context:

```typescript
// Current: Full output
output: `
### Analysis of project structure
The project has the following structure:
- apps/
  - web/
    - src/
      - components/
        - Button.tsx
        - Input.tsx
        ... [500 more lines]
`

// Proposed: Compressed summary
output: `
SUMMARY: Analyzed project structure (487 files, 3 apps)
KEY_FILES: apps/web/src/index.tsx, apps/api/src/index.ts
DETAILS_PATH: .claude/orchestrator-state/swarm/outputs/unit_xxx.md
`
```

#### Solution 3B: External Storage for Outputs (Immediate)

Write full outputs to files, pass only references:

```typescript
function recordResult(task: SwarmTask, unitId: string, output: string) {
  // Write full output to file
  const outputPath = path.join(SWARM_DIR, 'outputs', `${unitId}.md`);
  fs.writeFileSync(outputPath, output);

  // Store only summary in task state
  const summary = summarizeOutput(output, MAX_SUMMARY_LENGTH);

  task.results.push({
    unit_id: unitId,
    summary: summary,           // Short summary in memory
    full_output_path: outputPath // Full output on disk
  });
}
```

#### Solution 3C: Rolling Context Window (Medium-term)

Only keep recent/relevant context:

```
┌─────────────────────────────────────────────────────────────────┐
│                    Rolling Context Window                        │
│                                                                  │
│  [ALWAYS KEEP]                                                  │
│  - Original task description                                    │
│  - Current phase status                                         │
│  - Active work unit details                                     │
│                                                                  │
│  [SUMMARIZE & DISCARD]                                          │
│  - Completed unit outputs → 1-line summary each                 │
│  - Previous phase details → phase summary only                  │
│  - Tool call history → last 3 calls only                        │
│                                                                  │
│  [EXTERNAL REFERENCE]                                           │
│  - Full outputs → file paths                                    │
│  - Detailed metrics → state files                               │
└─────────────────────────────────────────────────────────────────┘
```

#### Solution 3D: Phased Execution with Context Reset (Immediate)

Split swarm into phases that reset context:

```
Phase 1: Analysis (new context)
  - Explore codebase
  - Document findings to file
  - END PHASE (context cleared)

Phase 2: Planning (new context)
  - Read analysis file
  - Create implementation plan
  - END PHASE (context cleared)

Phase 3: Implementation (new context)
  - Read plan file
  - Execute changes
  - END PHASE (context cleared)

Phase 4: Synthesis (new context)
  - Read all output files
  - Generate final summary
```

---

## Implementation Priority Matrix

| Solution | Impact | Effort | Priority |
|----------|--------|--------|----------|
| 1A: Background batching | High | Low | P0 |
| 3A: Output compression | High | Low | P0 |
| 3B: External storage | High | Medium | P0 |
| 2C: Orchestrator pre-check | Medium | Low | P1 |
| 2A: Validation phase | High | Medium | P1 |
| 1C: Chunked decomposition | Medium | Low | P1 |
| 3D: Phased context reset | High | Medium | P2 |
| 2B: Worker escalation | Medium | Medium | P2 |
| 3C: Rolling context | High | High | P3 |
| 1B: Worker pool | High | Very High | P4 |

---

## Immediate Actions (P0)

### Action 1: Update Swarm Skill

```markdown
<!-- .claude/skills/swarm/SKILL.md additions -->

## Parallel Execution

When spawning workers, ALWAYS:
1. Use `run_in_background: true` for ALL Task calls
2. Spawn all ready workers in a SINGLE message with multiple Task blocks
3. Use TaskOutput with `block: false` to check progress
4. Only block when all workers need results to continue

## Output Management

After each worker completes:
1. Extract ONLY the key findings (max 200 words)
2. Write full output to `.claude/orchestrator-state/swarm/outputs/{unit_id}.md`
3. Pass only summary to next phase

## Pre-Decomposition Checklist

Before calling decompose, verify:
- [ ] All file paths mentioned exist
- [ ] Scope is clearly defined
- [ ] No ambiguous requirements
- [ ] User has provided sufficient context

If any fail, use AskUserQuestion FIRST.
```

### Action 2: Add Output Summarization

```typescript
// swarm-coordinator.ts addition
function summarizeOutput(output: string, maxLength: number = 500): string {
  // Extract key sections
  const lines = output.split('\n');
  const keyLines = lines.filter(l =>
    l.includes('SUCCESS') ||
    l.includes('FAIL') ||
    l.includes('Created') ||
    l.includes('Modified') ||
    l.includes('Error') ||
    l.startsWith('#')
  );

  const summary = keyLines.slice(0, 10).join('\n');
  return summary.length > maxLength
    ? summary.slice(0, maxLength) + '...'
    : summary;
}
```

### Action 3: File-Based Output Storage

```typescript
// swarm-coordinator.ts modifications
recordResult(task, unitId, output, ...) {
  // Write full output to file
  const outputDir = path.join(SWARM_DIR, 'outputs', task.task_id);
  ensureDir(outputDir);
  const outputPath = path.join(outputDir, `${unitId}.md`);
  fs.writeFileSync(outputPath, output);

  // Only store summary in memory
  const result: WorkUnitResult = {
    unit_id: unitId,
    success,
    output: summarizeOutput(output, 300),  // Short summary only
    output_path: outputPath,                // Reference to full output
    files_modified,
    error,
    execution_time_ms
  };

  task.results.push(result);
}
```

---

## Metrics to Track Post-Implementation

| Metric | Current Baseline | Target |
|--------|-----------------|--------|
| Swarm completion time (5 workers) | ~5 minutes | ~2 minutes |
| Context tokens at synthesis | ~30,000 | ~15,000 |
| Worker failures due to ambiguity | Unknown | < 10% |
| Questions asked before decompose | 0% | > 50% when needed |

---

## Files to Modify

| File | Changes |
|------|---------|
| `.claude/skills/swarm/SKILL.md` | Add parallel execution, pre-check, output management |
| `.claude/hooks/lib/swarm-coordinator.ts` | Add summarizeOutput, file-based storage |
| `.claude/hooks/swarm-executor.ts` | Add 'validate' action |
| `.claude/settings.json` | Add swarm output config |
