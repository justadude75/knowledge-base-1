# Comparative Analysis: Full Opus Model Toggle for Swarm

**Analysis Date:** 2026-01-06
**Feature:** Optional switch to override all worker models to Opus

---

## Current Model Routing Architecture

### Model Assignment by Domain

| Domain | Current Model | Rationale |
|--------|--------------|-----------|
| `research` | **haiku** | Fast exploration, simple queries |
| `software-dev` | **sonnet** | Balanced implementation |
| `testing` | **sonnet** | Test generation needs good reasoning |
| `documentation` | **sonnet** | Clear writing, adequate complexity |
| `devops` | **sonnet** | Script generation, config files |
| `data-analysis` | **sonnet** | Data processing logic |
| `code-review` | **opus** | Security, architecture (already Opus) |
| `project-mgmt` | **haiku** | Simple planning, tracking |
| `browser-testing` | **sonnet** | Visual analysis, navigation |

### Current Flow

```
User Request → Domain Router → getPreferredModel(domain) → Worker Spawned
                                        ↓
                            capability-registry.json
                            (per-domain model assignment)
```

---

## Proposed Feature: `--opus` / `forceOpus` Toggle

### Configuration Options

**Option A: CLI Flag**
```bash
/swarm --opus "Analyze this codebase comprehensively"
```

**Option B: Settings Configuration**
```json
// .claude/settings.json
{
  "orchestrator": {
    "swarm": {
      "forceModel": null,       // null = use domain defaults
      "forceModel": "opus"      // Override all workers to opus
    }
  }
}
```

**Option C: Per-Task Override**
```json
// swarm-executor input
{
  "action": "init",
  "task": "Complex analysis task",
  "forceModel": "opus"
}
```

---

## Comparative Analysis

### Dimension 1: Quality vs. Cost

| Metric | Mixed Model (Current) | Full Opus |
|--------|----------------------|-----------|
| **Output Quality** | Variable (good for most) | Consistently highest |
| **Reasoning Depth** | Domain-appropriate | Maximum across all |
| **Edge Case Handling** | May miss subtle issues | Better at ambiguity |
| **Token Cost** | ~$0.015-0.075/1K | ~$0.15/1K (10x haiku) |
| **5-worker Swarm Cost** | ~$0.50-2.00 | ~$5.00-15.00 |

**Cost Multiplier:** Full Opus swarm costs approximately **5-10x** more than mixed model.

### Dimension 2: Latency

| Model | Tokens/sec | 5K Token Response |
|-------|-----------|-------------------|
| Haiku | ~400 | ~12 seconds |
| Sonnet | ~150 | ~33 seconds |
| Opus | ~80 | ~62 seconds |

**5-Worker Parallel Execution:**
- Mixed: Bottleneck on slowest (Sonnet) ~33 seconds
- Full Opus: All workers ~62 seconds

**Latency Impact:** ~2x slower for parallel execution.

### Dimension 3: Quality by Task Type

| Task Type | Haiku | Sonnet | Opus | Best For |
|-----------|-------|--------|------|----------|
| File discovery | ★★★ | ★★★ | ★★★ | Any |
| Simple grep/glob | ★★★ | ★★★ | ★★★ | Any |
| Code implementation | ★★ | ★★★ | ★★★★ | Sonnet+ |
| Complex refactoring | ★ | ★★★ | ★★★★ | Opus |
| Security audit | ★ | ★★ | ★★★★ | Opus |
| Architecture analysis | ★ | ★★ | ★★★★ | Opus |
| Synthesis/reasoning | ★★ | ★★★ | ★★★★ | Opus |
| Documentation | ★★ | ★★★ | ★★★★ | Sonnet+ |

### Dimension 4: Use Cases for Full Opus

**High Value (Justify Cost):**
1. **Security Audits** - Finding subtle vulnerabilities
2. **Architecture Reviews** - Holistic system analysis
3. **Complex Refactoring** - Multi-file restructuring
4. **M&A Due Diligence** - Comprehensive codebase assessment
5. **Critical Bug Investigation** - Deep root cause analysis
6. **API Design Review** - Consistency, patterns, edge cases

**Low Value (Cost Not Justified):**
1. File/folder exploration
2. Simple CRUD implementations
3. Documentation updates
4. Test file generation (boilerplate)
5. Configuration file edits

### Dimension 5: Hybrid Approaches

**Option 1: Selective Opus Escalation**
- Start with default models
- Escalate to Opus on:
  - Worker failure (retry with Opus)
  - Low confidence score
  - Complex dependency graph

**Option 2: Opus for Synthesis Only**
- Workers use domain defaults
- Final synthesis/aggregation uses Opus
- Cost: ~20% increase vs. 500%+ increase

**Option 3: Opus for Critical Path**
- Identify critical work units (high priority, many dependents)
- Only those use Opus
- Non-critical use defaults

---

## Implementation Design

### SwarmConfig Extension

```typescript
export interface SwarmConfig {
  max_parallel_workers: number;
  default_model: ModelTier;
  checkpoint_frequency: 'never' | 'phase' | 'unit';
  auto_retry_failed: boolean;
  max_retries: number;

  // NEW: Model override options
  forceModel?: ModelTier;              // Override all workers
  synthesisModel?: ModelTier;          // Override for synthesis phase only
  escalationModel?: ModelTier;         // Model for retry on failure
  criticalPathModel?: ModelTier;       // Model for high-priority units
}
```

### Updated Model Selection Logic

```typescript
function selectModelForUnit(
  unit: WorkUnit,
  config: SwarmConfig,
  routingResult: DomainRoutingResult
): ModelTier {
  // Priority 1: Force model (--opus flag)
  if (config.forceModel) {
    return config.forceModel;
  }

  // Priority 2: Critical path override
  if (config.criticalPathModel && unit.priority >= HIGH_PRIORITY) {
    return config.criticalPathModel;
  }

  // Priority 3: Domain-specific model (current behavior)
  const orchestratorConfig = routingResult.sub_orchestrator_prompts.find(
    p => p.domain === unit.domain
  );

  return orchestratorConfig?.model_tier || config.default_model;
}
```

### Settings.json Integration

```json
{
  "orchestrator": {
    "swarm": {
      "forceModel": null,
      "synthesisModel": "opus",
      "escalationModel": "opus",
      "criticalPathModel": "opus"
    }
  }
}
```

### Swarm Executor Update

```typescript
// swarm-executor.ts - Updated input handling
interface SwarmInput {
  action: 'init' | 'decompose' | 'next' | 'result' | 'synthesize' | 'status';
  task?: string;
  forceModel?: ModelTier;  // NEW: Per-invocation override
  // ...
}

// Apply force model to config
if (input.forceModel) {
  config.forceModel = input.forceModel;
}
```

---

## Cost-Benefit Analysis Matrix

| Scenario | Model Strategy | Est. Cost | Quality | Recommended |
|----------|---------------|-----------|---------|-------------|
| Quick exploration | Mixed (haiku/sonnet) | $0.50 | Good | Yes |
| Feature implementation | Mixed | $1.00 | Good | Yes |
| Security audit | Full Opus | $8.00 | Excellent | Yes |
| Architecture review | Full Opus | $10.00 | Excellent | Yes |
| Routine refactoring | Mixed | $1.50 | Good | Yes |
| Critical production bug | Full Opus | $12.00 | Excellent | Yes |
| Documentation update | Mixed | $0.75 | Good | Yes |
| Code review (PR) | Opus synthesis | $3.00 | Very Good | Yes |

---

## Recommendation

### Implement Tiered Override System

1. **`forceModel`** - Full override for critical tasks (rare use)
2. **`synthesisModel: opus`** - Always use Opus for final aggregation
3. **`escalationModel: opus`** - Retry failures with Opus
4. **`criticalPathModel: opus`** - High-priority units get Opus

### Default Configuration

```json
{
  "orchestrator": {
    "swarm": {
      "forceModel": null,           // No global override
      "synthesisModel": "opus",     // Better final synthesis
      "escalationModel": "opus",    // Retry with better model
      "criticalPathModel": null     // Domain defaults for now
    }
  }
}
```

### Usage Pattern

```
Normal tasks:    /swarm "implement feature X"     → Mixed models
Critical tasks:  /swarm --opus "audit security"   → All Opus
```

---

## Metrics to Track

Post-implementation, collect:

1. **Quality metrics** - Success rate by model tier
2. **Cost metrics** - Token usage per swarm execution
3. **Latency metrics** - Time to completion by strategy
4. **Escalation rate** - How often workers fail and escalate

This data will inform whether `criticalPathModel` should default to Opus.

---

## Files to Modify

| File | Change |
|------|--------|
| `.claude/hooks/lib/types.ts` | Add new SwarmConfig fields |
| `.claude/hooks/lib/swarm-coordinator.ts` | Add model selection logic |
| `.claude/hooks/swarm-executor.ts` | Handle forceModel input |
| `.claude/settings.json` | Add swarm model config section |
| `.claude/skills/swarm/SKILL.md` | Document --opus flag |

---

## Conclusion

**Implement the feature** with a tiered approach:
- Default: Mixed model (cost-efficient)
- Synthesis: Always Opus (quality at minimal cost)
- Escalation: Opus retry (smart fallback)
- Force: Full Opus via flag (user choice for critical work)

This provides flexibility while maintaining cost efficiency by default.
