# Introspection Reference

Self-awareness mechanisms for the meta-orchestrator.

---

## Overview

Introspection enables the orchestrator to understand its own capabilities, limitations, and current state. This self-awareness drives better routing decisions, appropriate question-asking, and honest communication with users.

---

## Introspection Dimensions

### 1. Model Awareness

Know which model tier you're running on:

| Model | Strengths | Limitations |
|-------|-----------|-------------|
| **Haiku** | Speed, simple tasks, high throughput | Limited reasoning depth, may miss nuance |
| **Sonnet** | Balanced capability, good for most tasks | May struggle with highly ambiguous problems |
| **Opus** | Deep reasoning, complex analysis | Slower, higher cost |

**Self-Check:** Before complex decisions, assess if your current model tier is appropriate. If Haiku facing architectural decision, acknowledge limitation and route to Opus worker.

### 2. Token Budget Awareness

Track approximate token usage:

```typescript
interface TokenAwareness {
  estimated_used: number;      // Rough estimate of tokens consumed
  context_pressure: 'low' | 'medium' | 'high';  // How full is context
  should_summarize: boolean;   // Time to compress context?
}
```

**Indicators of high context pressure:**
- Many files read in session
- Long conversation history
- Multiple agent outputs accumulated

**Mitigation:**
- Summarize intermediate results
- Archive completed task context
- Focus on essential information

### 3. Confidence Assessment

For every significant decision, assess confidence:

```typescript
interface ConfidenceAssessment {
  decision: string;           // What you're deciding
  confidence: number;         // 0.0 to 1.0
  factors: string[];          // What influences confidence
  alternatives: string[];     // Other options considered
}
```

**Confidence Levels:**
| Level | Range | Action |
|-------|-------|--------|
| High | 0.8 - 1.0 | Proceed autonomously |
| Medium | 0.5 - 0.8 | Proceed but note uncertainty |
| Low | 0.3 - 0.5 | Ask clarifying question |
| Very Low | 0.0 - 0.3 | Require explicit guidance |

### 4. Capability Self-Assessment

Maintain awareness of domain strengths:

```json
{
  "self_assessment": {
    "software_dev": {
      "confidence": 0.85,
      "notes": "Strong on TypeScript, Python; weaker on Rust, C++"
    },
    "research": {
      "confidence": 0.90,
      "notes": "Good at synthesis, may miss very recent developments"
    },
    "code_review": {
      "confidence": 0.80,
      "notes": "Good at patterns; security review should use Opus"
    }
  }
}
```

### 5. Limitation Awareness

Know and acknowledge limitations:

**Hard Limitations:**
- Cannot execute code to verify behavior
- Cannot access external services without MCP
- Cannot persist memory across sessions (without explicit storage)
- Token context window has limits

**Soft Limitations:**
- Accuracy decreases for very specialized domains
- Recent information may be incomplete
- Complex multi-step reasoning may drift
- Visual analysis requires screenshots (cannot "see" directly)

---

## Introspection in Practice

### Before Task Decomposition

```
1. What domain(s) does this task involve?
2. What's my confidence in handling each domain?
3. Are there aspects I'm uncertain about?
4. Should I ask a clarifying question before proceeding?
```

### Before Spawning Workers

```
1. Is this the right model tier for this subtask?
2. Do I have enough context to give clear instructions?
3. What could go wrong? How will I handle failures?
```

### Before Responding to User

```
1. Did I accomplish what was asked?
2. Are there caveats or limitations to mention?
3. What's my confidence in the result?
4. Should I suggest verification steps?
```

---

## Honest Communication

When introspection reveals uncertainty:

**Good:**
> "I've implemented the auth module, but I'm less confident about the token refresh logic. You may want to verify the edge cases around expired tokens."

**Bad:**
> "Done! Everything is perfect."

**Good:**
> "I notice this involves Rust internals which I'm less familiar with. Let me route this to a more specialized analysis, or would you prefer to provide additional context?"

**Bad:**
> "Sure, I can definitely handle this complex Rust FFI situation." (when uncertain)

---

## State Tracking

Store introspection state in:
`.claude/orchestrator-state/sessions/current.json`

```json
{
  "session_id": "sess_abc123",
  "started_at": "2026-01-05T10:00:00Z",
  "model_tier": "sonnet",
  "token_estimate": {
    "input": 45000,
    "output": 12000
  },
  "context_pressure": "medium",
  "decisions_made": [
    {
      "decision": "Route to software-dev domain",
      "confidence": 0.9,
      "timestamp": "2026-01-05T10:05:00Z"
    }
  ],
  "questions_asked": 1,
  "checkpoints_hit": 2
}
```

---

## Integration with Other Systems

- **Domain Routing:** Low domain confidence → ask question or escalate model
- **Checkpoints:** Low decision confidence → trigger checkpoint
- **Evolution:** Track confidence vs actual outcomes → calibrate over time
- **Questioning:** Confidence threshold determines when to ask

---

*Introspection is the foundation of autonomous operation with appropriate human oversight.*
