# Evolution Patterns Reference

Learning and adaptation mechanisms for continuous improvement.

---

## Overview

Evolution enables the orchestrator to improve over time by:
- Tracking execution metrics
- Detecting patterns in successes and failures
- Updating capability confidence
- Refining routing decisions
- Learning from user feedback

---

## Metrics Collection

### Execution Metrics

Collected after every task:

```typescript
interface ExecutionMetrics {
  // Identification
  execution_id: string;
  task_type: string;
  domain: string;
  timestamp: string;

  // Performance
  duration_ms: number;
  token_usage: {
    input: number;
    output: number;
  };

  // Outcome
  success: boolean;
  error_count: number;
  retry_count: number;

  // Model
  model_used: 'haiku' | 'sonnet' | 'opus';
  model_appropriate: boolean;  // Was this the right model?

  // Context
  complexity: 'simple' | 'moderate' | 'complex';
  files_affected: number;
  workers_spawned: number;

  // Human interaction
  questions_asked: number;
  checkpoints_hit: number;
  user_modifications: number;  // Times user changed plan

  // Tags for pattern detection
  tags: string[];
}
```

### Storage Location

Metrics stored in:
`.claude/orchestrator-state/metrics/`

```
metrics/
├── performance.json          # Aggregated stats
└── history/
    ├── 2026-01/
    │   ├── exec_001.json
    │   ├── exec_002.json
    │   └── ...
    └── 2026-02/
        └── ...
```

---

## Pattern Detection

### Success Patterns

Identify what leads to successful outcomes:

```typescript
interface SuccessPattern {
  pattern_id: string;
  description: string;
  conditions: {
    domain: string;
    task_type: string;
    model: string;
    complexity: string;
  };
  success_rate: number;
  sample_size: number;
  confidence: number;
}
```

**Example patterns:**
- "TypeScript refactoring with Sonnet has 95% success rate"
- "Research tasks with Haiku complete 2x faster with same quality"
- "Security reviews with Opus catch 40% more issues"

### Failure Patterns

Identify what leads to failures:

```typescript
interface FailurePattern {
  pattern_id: string;
  description: string;
  conditions: {
    domain: string;
    task_type: string;
    model: string;
    complexity: string;
  };
  failure_rate: number;
  common_errors: string[];
  mitigation: string;
}
```

**Example patterns:**
- "E2E tests fail 60% when no browser context available"
- "Complex Rust tasks with Haiku have 40% failure rate"
- "Tasks without clarifying questions fail 2x more often"

### Pattern Detection Algorithm

```typescript
function detectPatterns(metrics: ExecutionMetrics[]): Pattern[] {
  const patterns: Pattern[] = [];

  // Group by domain + task_type + model
  const groups = groupBy(metrics, m =>
    `${m.domain}:${m.task_type}:${m.model_used}`
  );

  for (const [key, group] of groups) {
    if (group.length < 10) continue;  // Need minimum sample

    const successRate = group.filter(m => m.success).length / group.length;

    if (successRate > 0.9) {
      patterns.push({
        type: 'success',
        conditions: parseKey(key),
        success_rate: successRate,
        sample_size: group.length,
        confidence: calculateConfidence(group.length, successRate)
      });
    }

    if (successRate < 0.6) {
      patterns.push({
        type: 'failure',
        conditions: parseKey(key),
        failure_rate: 1 - successRate,
        common_errors: extractCommonErrors(group),
        sample_size: group.length
      });
    }
  }

  return patterns;
}
```

---

## Registry Updates

### Confidence Adjustment

Update capability registry based on outcomes:

```typescript
function updateConfidence(
  domain: string,
  outcome: 'success' | 'failure',
  registry: CapabilityRegistry
): void {
  const domainConfig = registry.domains[domain];

  // Exponential moving average
  const alpha = 0.1;  // Learning rate
  const outcomeValue = outcome === 'success' ? 1.0 : 0.0;

  domainConfig.confidence =
    domainConfig.confidence * (1 - alpha) + outcomeValue * alpha;

  // Update success rate
  domainConfig.total_tasks++;
  if (outcome === 'success') {
    domainConfig.success_rate =
      (domainConfig.success_rate * (domainConfig.total_tasks - 1) + 1)
      / domainConfig.total_tasks;
  } else {
    domainConfig.success_rate =
      (domainConfig.success_rate * (domainConfig.total_tasks - 1))
      / domainConfig.total_tasks;
  }
}
```

### Limitation Discovery

Add new limitations when failures occur:

```typescript
function checkForNewLimitation(
  execution: ExecutionMetrics,
  registry: CapabilityRegistry
): void {
  if (!execution.success) {
    const errorPattern = analyzeError(execution);

    if (isNovelLimitation(errorPattern, registry)) {
      registry.domains[execution.domain].known_limitations.push({
        description: errorPattern.description,
        discovered_at: execution.timestamp,
        frequency: 1
      });
    }
  }
}
```

---

## Routing Optimization

### Model Selection Learning

Track which models work best for which tasks:

```typescript
interface ModelPerformance {
  task_type: string;
  domain: string;
  model: string;
  avg_duration_ms: number;
  success_rate: number;
  token_efficiency: number;  // quality per token
  sample_size: number;
}

function optimizeModelSelection(
  performances: ModelPerformance[]
): ModelRecommendations {
  const recommendations: ModelRecommendations = {};

  // Group by task_type + domain
  const groups = groupBy(performances, p => `${p.domain}:${p.task_type}`);

  for (const [key, group] of groups) {
    // Score each model: success_rate * 0.6 + efficiency * 0.3 + speed * 0.1
    const scored = group.map(p => ({
      model: p.model,
      score: p.success_rate * 0.6 +
             p.token_efficiency * 0.3 +
             (1 / p.avg_duration_ms) * 0.1
    }));

    recommendations[key] = scored.sort((a, b) => b.score - a.score)[0].model;
  }

  return recommendations;
}
```

### Question Pattern Learning

Learn when questions lead to better outcomes:

```typescript
interface QuestionOutcome {
  question_type: string;
  context: string;
  asked: boolean;
  subsequent_success: boolean;
}

function shouldAskQuestion(
  context: TaskContext,
  questionHistory: QuestionOutcome[]
): boolean {
  const similar = findSimilarContexts(context, questionHistory);

  const askedSuccessRate = similar
    .filter(q => q.asked)
    .reduce((sum, q) => sum + (q.subsequent_success ? 1 : 0), 0)
    / similar.filter(q => q.asked).length;

  const notAskedSuccessRate = similar
    .filter(q => !q.asked)
    .reduce((sum, q) => sum + (q.subsequent_success ? 1 : 0), 0)
    / similar.filter(q => !q.asked).length;

  // Ask if asking leads to significantly better outcomes
  return askedSuccessRate > notAskedSuccessRate + 0.1;
}
```

---

## Feedback Integration

### User Feedback Signals

Track implicit and explicit feedback:

```typescript
interface UserFeedback {
  // Explicit
  explicit_rating?: 1 | 2 | 3 | 4 | 5;
  explicit_comment?: string;

  // Implicit
  accepted_result: boolean;       // User used the output
  modifications_made: number;     // How much user changed output
  follow_up_needed: boolean;      // Did user ask for fixes
  time_to_acceptance_ms: number;  // How long before accepting
}
```

### Feedback-Based Adjustment

```typescript
function adjustFromFeedback(
  feedback: UserFeedback,
  execution: ExecutionMetrics,
  registry: CapabilityRegistry
): void {
  // Calculate implicit quality score
  let qualityScore = 1.0;

  if (!feedback.accepted_result) qualityScore *= 0.5;
  if (feedback.modifications_made > 5) qualityScore *= 0.7;
  if (feedback.follow_up_needed) qualityScore *= 0.8;

  // Explicit feedback overrides
  if (feedback.explicit_rating) {
    qualityScore = feedback.explicit_rating / 5;
  }

  // Update registry with quality-weighted outcome
  updateConfidenceWeighted(
    execution.domain,
    qualityScore,
    registry
  );
}
```

---

## Evolution Cycle

```
        ┌─────────────────────────────────────────┐
        │                                         │
        ▼                                         │
   ┌─────────┐                                    │
   │ Execute │                                    │
   │  Task   │                                    │
   └────┬────┘                                    │
        │                                         │
        ▼                                         │
   ┌─────────┐                                    │
   │ Collect │                                    │
   │ Metrics │                                    │
   └────┬────┘                                    │
        │                                         │
        ▼                                         │
   ┌─────────┐      ┌─────────┐                   │
   │ Detect  │──────▶ Update  │                   │
   │Patterns │      │Registry │                   │
   └────┬────┘      └─────────┘                   │
        │                                         │
        ▼                                         │
   ┌─────────┐      ┌─────────┐                   │
   │Optimize │──────▶ Improve │───────────────────┘
   │ Routing │      │ Future  │
   └─────────┘      │Decisions│
                    └─────────┘
```

---

## Implementation Notes

### Minimum Sample Sizes

Don't draw conclusions from too few samples:

| Decision Type | Minimum Samples |
|---------------|-----------------|
| Model recommendation | 20 |
| Confidence adjustment | 5 |
| Pattern detection | 10 |
| Limitation discovery | 3 |

### Evolution Frequency

- **After each task:** Update basic metrics
- **Hourly:** Aggregate metrics, detect patterns
- **Daily:** Update registry, optimize routing
- **Weekly:** Full pattern analysis, limitation review

### Cold Start

For new installations with no history:
1. Use conservative default confidences
2. Prioritize exploration over exploitation
3. Ask more questions initially
4. Gradually reduce question frequency as confidence builds

---

*Evolution is gradual improvement. Every execution is a learning opportunity.*
