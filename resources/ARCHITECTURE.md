# Component Architecture

Detailed technical documentation of the meta-orchestrator system components.

## Table of Contents

1. [System Overview](#system-overview)
2. [Knowledge Systems](#knowledge-systems)
3. [Self-Improvement Engine](#self-improvement-engine)
4. [Adaptive Routing](#adaptive-routing)
5. [Swarm Execution](#swarm-execution)
6. [Data Flow](#data-flow)

---

## System Overview

The meta-orchestrator is a layered system where each component builds on the previous:

```
┌────────────────────────────────────────────────────────────────────────┐
│                          PRESENTATION LAYER                             │
│   Skills, Commands, Hooks (user-facing interfaces)                      │
├────────────────────────────────────────────────────────────────────────┤
│                          ORCHESTRATION LAYER                            │
│   Adaptive Router, Swarm Coordinator, Domain Router                     │
├────────────────────────────────────────────────────────────────────────┤
│                          INTELLIGENCE LAYER                             │
│   Behavior Modifier, Pattern Detector, Self-Improvement Engine          │
├────────────────────────────────────────────────────────────────────────┤
│                          COMMUNICATION LAYER                            │
│   Blackboard, Output Compressor, MCP Manager                            │
├────────────────────────────────────────────────────────────────────────┤
│                          PERSISTENCE LAYER                              │
│   State files, Execution records, Capability registry                   │
└────────────────────────────────────────────────────────────────────────┘
```

---

## Knowledge Systems

### 1. Capability Registry

**Location:** `.claude/orchestrator-state/capabilities/registry.json`

Tracks what the system can and cannot do:

```typescript
interface CapabilityRegistry {
  version: string;
  last_updated: string;
  domains: Record<DomainType, {
    enabled: boolean;
    confidence: number;           // 0-1 learned confidence
    success_rate: number | null;  // Actual success rate
    total_tasks: number;
    preferred_model: ModelTier;
    sub_capabilities: Record<string, SubCapability>;
    known_limitations: string[];
  }>;
  model_routing: Record<ModelTier, {
    best_for: string[];
    avoid_for: string[];
  }>;
  global_limitations: string[];
}
```

**Update Flow:**
```
Task Completion → capability-updater.js → Registry Update
                                              │
                        ┌─────────────────────┴─────────────────────┐
                        ▼                                           ▼
                 Success Rate                               Confidence
                  Calculation                                 Adjustment
```

### 2. Blackboard (Shared Memory)

**Location:** `.claude/orchestrator-state/blackboard/`

Inter-worker communication without context bloat:

```typescript
interface BlackboardEntry {
  entry_id: string;
  key: string;              // e.g., "worker:unit_123"
  value: unknown;           // Discovery data
  posted_by: string;        // Source worker ID
  timestamp: string;
  expires_at: string;       // TTL for cleanup
  tags: string[];           // For querying
  access_count: number;
  metadata?: Record<string, unknown>;
}
```

**Usage Pattern:**
```
Worker 1: Discovers API schema
    │
    ▼
bb.post('api:schema', schema, 'worker1', ['api', 'task-123'])
    │
    ▼
Worker 2: Needs API info
    │
    ▼
bb.query({ tags: ['api'] }) → Gets schema without re-discovering
```

**Key Functions:**
- `post(key, value, source, tags)` - Add entry
- `query({ tags, key_pattern })` - Search entries
- `read(key)` - Get specific entry
- `has(key)` - Check existence

### 3. Memory System

**Location:** `.claude/orchestrator-state/memory/`

Long-term storage for learned knowledge:

```typescript
type MemoryType =
  | 'experience'    // Past task outcomes
  | 'pattern'       // Detected patterns
  | 'error'         // Error resolutions
  | 'preference'    // User preferences
  | 'knowledge';    // Domain knowledge

interface MemoryEntry {
  memory_id: string;
  type: MemoryType;
  domain: DomainType;
  content: {
    summary: string;
    details: string;
    context: Record<string, unknown>;
  };
  metadata: {
    relevance_score: number;
    access_count: number;
    tags: string[];
  };
  embeddings?: {
    text_hash: string;
    vector?: number[];  // For semantic search
  };
}
```

---

## Self-Improvement Engine

**Location:** `.claude/hooks/lib/self-improvement/`

STOP-inspired (Self-Taught OPtimizer) autonomous improvement system.

### Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      SELF-IMPROVEMENT ENGINE                             │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐               │
│  │  Execution   │───▶│   Pattern    │───▶│  Hypothesis  │               │
│  │  Recorder    │    │  Detector    │    │  Generator   │               │
│  └──────────────┘    └──────────────┘    └──────────────┘               │
│         │                                        │                       │
│         │                                        ▼                       │
│         │            ┌──────────────┐    ┌──────────────┐               │
│         └───────────▶│    A/B       │◀───│   Safety     │               │
│                      │   Testing    │    │  Guardrails  │               │
│                      └──────────────┘    └──────────────┘               │
│                             │                    │                       │
│                             ▼                    ▼                       │
│                      ┌─────────────────────────────┐                    │
│                      │   Applied Improvements      │                    │
│                      └─────────────────────────────┘                    │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

### Components

#### Execution Recorder
Records every task execution:

```typescript
interface ExecutionRecord {
  execution_id: string;
  timestamp: string;
  duration_ms: number;
  task_type: string;
  task_complexity: 'simple' | 'medium' | 'complex';
  approach_used: string;
  tools_used: string[];
  success: boolean;
  quality_score: number;      // 0-1
  tokens_used: number;
  cost_usd: number;
  domain: string;
  error_count: number;
  what_worked: string[];
  what_failed: string[];
  suggestions: string[];
}
```

#### Pattern Detector
Analyzes execution history for patterns:

```typescript
// Pattern types detected:
- tool_pattern:     Tool combinations that work well together
- success_pattern:  Conditions that predict success
- failure_pattern:  Conditions that predict failure
- efficiency_pattern: Approaches that minimize tokens/time
```

#### Hypothesis Generator
Creates testable improvement hypotheses:

```typescript
interface Hypothesis {
  hypothesis_id: string;
  pattern_id: string;
  description: string;
  change_type: 'prompt_modification' | 'parameter_tuning' | 'tool_selection';
  current_value: unknown;
  proposed_value: unknown;
  expected_improvement: number;  // Percentage
  confidence: number;
  required_p_value: number;
}
```

#### A/B Testing
Validates hypotheses before applying:

```typescript
interface Experiment {
  experiment_id: string;
  hypothesis_id: string;
  status: 'pending' | 'running' | 'completed' | 'cancelled';
  control_config: ExperimentConfig;
  variant_config: ExperimentConfig;
  traffic_split: number;  // 0.5 = 50/50
  control_results: ExperimentResults;
  variant_results: ExperimentResults;
  winner?: 'control' | 'variant' | 'no_difference';
  p_value?: number;
}
```

#### Safety Guardrails

```typescript
const DEFAULT_SAFETY_CONFIG = {
  allowed_change_types: [
    'prompt_modification',
    'parameter_tuning',
    'tool_selection',
  ],
  blocked_change_types: ['model_selection'],
  max_prompt_change_percent: 20,
  min_test_cases: 10,
  min_improvement_percent: 5,
  required_p_value: 0.05,
  auto_rollback_on_degradation: true,
  degradation_threshold_percent: 10,
};
```

### Improvement Cycle

```
1. Record Execution
   └─▶ Store in .claude/state/self-improvement/executions/

2. Detect Patterns (periodic)
   └─▶ Analyze last N executions
   └─▶ Identify recurring success/failure conditions

3. Generate Hypotheses
   └─▶ Convert patterns to testable changes
   └─▶ Filter through safety guardrails

4. Run Experiments
   └─▶ Split traffic between control/variant
   └─▶ Collect metrics for both groups

5. Apply Improvements
   └─▶ If variant wins with p < 0.05
   └─▶ Update behavior rules
   └─▶ Monitor for degradation
```

---

## Adaptive Routing

**Location:** `.claude/hooks/adaptive-router.ts`

### Flow

```
User Prompt
    │
    ▼
┌─────────────────────────────────────────┐
│          COMPLEXITY SCORING             │
│  - Keyword analysis                     │
│  - File pattern detection               │
│  - Historical complexity data           │
└─────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────┐
│          DOMAIN DETECTION               │
│  - Keyword matching                     │
│  - File type analysis                   │
│  - Intent classification                │
└─────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────┐
│        BEHAVIOR RULES CHECK             │
│  - Load rules from rules.json           │
│  - Match conditions against context     │
│  - Apply model overrides                │
└─────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────┐
│          MODEL SELECTION                │
│  Priority order:                        │
│  1. Force override (settings)           │
│  2. Behavior rule match                 │
│  3. Domain default                      │
│  4. Complexity-based                    │
└─────────────────────────────────────────┘
```

### Behavior Modifier

**Location:** `.claude/hooks/lib/behavior-modifier.ts`

```typescript
interface BehaviorRule {
  rule_id: string;
  source: 'system' | 'pattern' | 'manual';
  condition: BehaviorCondition;
  action: BehaviorAction;
  priority: number;
  enabled: boolean;
  applied_count: number;
  success_rate: number;
}

type BehaviorCondition =
  | { type: 'keyword'; keywords: string[] }
  | { type: 'domain'; domain: DomainType }
  | { type: 'complexity'; complexity_range: { min: number; max: number } }
  | { type: 'error_pattern'; error_pattern: string }
  | { type: 'composite'; operator: 'and' | 'or'; sub_conditions: BehaviorCondition[] };

type BehaviorAction =
  | { type: 'model_override'; model: ModelTier }
  | { type: 'retry_with_model'; model: ModelTier }
  | { type: 'skip_hook'; hook_name: string }
  | { type: 'add_context'; context_addition: string };
```

---

## Swarm Execution

**Location:** `.claude/hooks/swarm-executor.ts`

### Execution Flow

```
/swarm "task"
    │
    ▼
┌─────────────────────────────────────────┐
│              INIT                        │
│  - Create task record                   │
│  - Initialize blackboard                │
└─────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────┐
│            DECOMPOSE                     │
│  - Break into work units                │
│  - Identify dependencies                │
│  - Assign domains                       │
└─────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────┐
│              EXECUTE                     │
│  - Spawn workers (max 5 parallel)       │
│  - Route to appropriate models          │
│  - Workers post to blackboard           │
│  - Compress outputs (150 char max)      │
└─────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────┐
│            SYNTHESIZE                    │
│  - Collect all worker outputs           │
│  - Query blackboard for context         │
│  - Use Opus for final synthesis         │
└─────────────────────────────────────────┘
```

### Worker Output Compression

```typescript
// Every worker output is compressed before returning to context
const MAX_CONTEXT_OUTPUT = 150;

// Full output stored on disk
const fullPath = writeFullOutput(taskId, unitId, output);

// Only summary goes to context
const compressed = {
  summary: output.slice(0, 150),
  files_modified: [...],
  full_output_path: fullPath
};

// Posted to blackboard for other workers
bb.post(`worker:${unitId}`, compressed, unitId, ['worker-output', taskId]);
```

---

## Data Flow

### Complete Request Lifecycle

```
┌──────────────────────────────────────────────────────────────────────┐
│                         USER REQUEST                                  │
└──────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    UserPromptSubmit Hook                              │
│                    (adaptive-router.js)                               │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  1. Score complexity                                            │  │
│  │  2. Detect domain                                               │  │
│  │  3. Sync behavior rules from patterns                           │  │
│  │  4. Apply matching rules                                        │  │
│  │  5. Return routing decision                                     │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                         EXECUTION                                     │
│  (Model selected based on routing decision)                           │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  If /swarm: swarm-executor.js handles decomposition             │  │
│  │  If single: direct execution with selected model                │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                      PostToolUse Hook                                 │
│                   (execution-tracker.js)                              │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Record: tool used, duration, success, tokens                   │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                          Stop Hook                                    │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  execution-tracker.js    → Finalize execution record            │  │
│  │  capability-updater.js   → Update domain capabilities           │  │
│  │  capability-optimizer.js → Optimize model routing               │  │
│  │  session-recovery.js     → Save recovery point                  │  │
│  │  metrics-collector.js    → Aggregate metrics                    │  │
│  │  observability-exporter  → Generate reports                     │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    SELF-IMPROVEMENT (periodic)                        │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  1. Load execution history                                      │  │
│  │  2. Detect patterns                                             │  │
│  │  3. Generate hypotheses                                         │  │
│  │  4. Run experiments                                             │  │
│  │  5. Apply validated improvements                                │  │
│  │  6. Update behavior rules                                       │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

---

## File Reference

| Component | Source | Compiled |
|-----------|--------|----------|
| Adaptive Router | `hooks/adaptive-router.ts` | `hooks/dist/adaptive-router.js` |
| Behavior Modifier | `hooks/lib/behavior-modifier.ts` | `hooks/dist/lib/behavior-modifier.js` |
| Blackboard | `hooks/lib/blackboard.ts` | `hooks/dist/lib/blackboard.js` |
| Swarm Coordinator | `hooks/lib/swarm-coordinator.ts` | `hooks/dist/lib/swarm-coordinator.js` |
| Self-Improvement | `hooks/lib/self-improvement/` | `hooks/dist/lib/self-improvement/` |
| Output Compressor | `hooks/lib/output-compressor.ts` | `hooks/dist/lib/output-compressor.js` |
| MCP Manager | `hooks/lib/mcp-manager.ts` | `hooks/dist/lib/mcp-manager.js` |

---

## Key Metrics

The system tracks:

| Metric | Location | Purpose |
|--------|----------|---------|
| Execution success rate | `orchestrator-state/metrics/` | Overall system health |
| Domain success rates | `capabilities/registry.json` | Per-domain performance |
| Behavior rule applications | `behavior/rules.json` | Rule effectiveness |
| Token usage | `mcp-state/token-usage.jsonl` | Cost tracking |
| Compression ratios | Execution records | Context efficiency |
