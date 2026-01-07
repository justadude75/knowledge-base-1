---
name: swarm
description: Trigger automated multi-agent swarm execution for complex tasks
command: /swarm
---

# Swarm Orchestration Skill

Invoke this skill to trigger automated multi-agent swarm execution for complex tasks.

## Usage

```
/swarm <task description>
```

## What It Does

When invoked, the swarm coordinator uses the **blackboard pattern** for emergent coordination:

1. **Decompose** - Break task into parallel work units posted to shared blackboard
2. **Claim** - Workers self-organize to claim available tasks (no orchestrator bottleneck)
3. **Execute** - Workers complete tasks and post results to blackboard
4. **Learn** - Shared learnings improve collective performance
5. **Synthesize** - Collect results from blackboard and present unified output

### Emergent Coordination (Blackboard Pattern)

```
┌─────────┐   ┌─────────┐   ┌─────────┐
│ Agent A │◄─►│ Agent B │◄─►│ Agent C │
└────┬────┘   └────┬────┘   └────┬────┘
     │             │             │
     └─────────────┼─────────────┘
                   ▼
          ┌───────────────┐
          │   BLACKBOARD  │
          │  - Task queue │
          │  - Results    │
          │  - Learnings  │
          └───────────────┘
```

Agents:
- Read blackboard for available work
- Claim tasks (conflict resolution via timestamp)
- Post results and learnings
- Adapt based on peer signals

## When to Use

- Complex multi-step implementations
- Tasks spanning multiple domains (code + tests + docs)
- Parallel workloads (search multiple locations, implement multiple features)
- Tasks requiring different model tiers (security review = Opus, implementation = Sonnet)

## Examples

```
/swarm Build a user authentication system with login, registration, password reset
/swarm Refactor the payment module and add comprehensive tests
/swarm Research best practices for caching, then implement Redis caching layer
```

## Swarm Patterns

The coordinator selects the optimal pattern based on task structure:

### Fan-Out (Parallel Independent)
Used when tasks have no dependencies:
```
Coordinator
    ├──► Worker A (feature 1)
    ├──► Worker B (feature 2)
    └──► Worker C (feature 3)
```

### Pipeline (Sequential)
Used when tasks depend on each other:
```
Coordinator
    └──► Worker A ──► Worker B ──► Worker C
```

### Map-Reduce (Distribute & Aggregate)
Used for large search/analysis tasks:
```
Coordinator
    ├──► Worker A (chunk 1) ──┐
    ├──► Worker B (chunk 2) ──┼──► Synthesize
    └──► Worker C (chunk 3) ──┘
```

## Configuration

Swarm behavior can be tuned in `.claude/settings.json`:

```json
{
  "orchestrator": {
    "swarm": {
      "max_parallel_workers": 5,
      "default_model": "sonnet",
      "checkpoint_frequency": "phase",
      "auto_retry_failed": true
    }
  }
}
```

## Worker Model Selection

| Complexity | Model | Use Case |
|------------|-------|----------|
| Simple/Mechanical | Haiku | File discovery, simple transforms |
| Standard | Sonnet | Implementation, testing, refactoring |
| Complex/Critical | Opus | Security review, architecture, debugging |

## Integration

The swarm skill integrates with:
- **Domain Router**: Determines which domains handle which parts
- **Checkpoint System**: Pauses at boundaries for approval
- **Memory System**: Records execution for future learning
- **Agent Lifecycle**: Tracks worker health and completion

## Output

After swarm completion, you'll receive:
- Summary of all work completed
- List of files created/modified
- Any errors or issues encountered
- Metrics (workers spawned, time taken)
