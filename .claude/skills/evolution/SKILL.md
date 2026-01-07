# Evolution Skill

## Purpose
Enables the meta-orchestrator to learn and improve based on past performance through pattern detection, capability updates, and semantic memory integration.

## Core Components

### 1. Metrics Collection
Location: `.claude/hooks/metrics-collector.ts`

Collected metrics:
- Session duration and token usage
- Task success/failure rates by domain
- Worker model performance
- Checkpoint approval rates
- Question patterns and outcomes

### 2. Pattern Detection
Location: `.claude/orchestrator-state/detected-patterns.json`

Pattern types:
- **High Success Patterns**: Tasks with ≥80% success rate
- **Failure Patterns**: Tasks with ≤30% success rate
- **Domain Affinity**: Which domains work well together
- **Model Preference**: Optimal model for task types

### 3. Capability Registry Updates
Location: `.claude/orchestrator-state/capabilities/registry.json`

Auto-updated fields:
- Per-domain confidence scores
- Worker success rates
- Recommended model tiers
- Discovered limitations

### 4. Semantic Memory
Location: `.claude/orchestrator-state/memory/`

Memory types:
- `experience`: Past task executions
- `pattern`: Detected patterns
- `error`: Error resolutions
- `preference`: User preferences
- `knowledge`: Domain knowledge

## Evolution Feedback Loop

```
Task Execution
     ↓
Metrics Collection (Stop hook)
     ↓
Pattern Analysis
     ↓
Registry Update
     ↓
Memory Storage (semantic + JSON)
     ↓
Improved Future Routing
```

## Learning Mechanisms

### Post-Session Learning
Triggered by the Stop hook (`metrics-collector.ts`):
1. Calculate session metrics
2. Detect success/failure patterns
3. Update capability confidence
4. Store experiences in memory

### Cross-Session Learning
Enabled by semantic memory:
1. Query similar past experiences
2. Retrieve relevant error resolutions
3. Apply learned patterns to new tasks

### Continuous Improvement
- Confidence scores adjust based on outcomes
- Failing approaches get lower priority
- Successful patterns get reinforced

## Configuration

```json
{
  "evolution": {
    "enabled": true,
    "pattern_detection_threshold": 0.8,
    "capability_update_frequency": "per_session",
    "memory_retention_days": 90
  }
}
```

## Integration Points

- **Domain Router**: Uses capability confidence for routing decisions
- **Checkpoint Controller**: Adjusts checkpoint frequency based on domain confidence
- **Recovery Manager**: Provides recovery suggestions from similar past sessions
- **Memory Utils**: Stores and retrieves learning data

## Metrics Dashboard

Key evolution metrics:
- `overall_success_rate`: Rolling success rate
- `domain_confidence`: Per-domain confidence scores
- `patterns_detected`: Count of detected patterns
- `memories_stored`: Total semantic memories

## Usage

Evolution happens automatically through hooks. Manual triggers:

```typescript
// Force pattern detection
import { detectPatterns } from './lib/metrics-collector.js';
detectPatterns();

// Query learning data
import { queryMemoriesAsync } from './lib/memory-utils.js';
const similar = await queryMemoriesAsync({
  type: 'experience',
  domain: 'software-dev',
  use_semantic: true
});
```
