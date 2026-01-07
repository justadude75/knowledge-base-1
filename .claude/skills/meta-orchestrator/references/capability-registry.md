# Capability Registry Reference

Schema and usage for tracking orchestrator capabilities and performance.

---

## Overview

The capability registry tracks:
- Success rates per domain and task type
- Preferred model tiers for different work
- Known limitations and edge cases
- Historical performance metrics

Location: `.claude/orchestrator-state/capabilities/registry.json`

---

## Registry Schema

```json
{
  "version": "1.0",
  "last_updated": "2026-01-05T10:00:00Z",
  "domains": {
    "software-dev": {
      "enabled": true,
      "confidence": 0.85,
      "success_rate": 0.88,
      "total_tasks": 150,
      "preferred_model": "sonnet",
      "sub_capabilities": {
        "typescript": { "confidence": 0.92, "success_rate": 0.95 },
        "python": { "confidence": 0.90, "success_rate": 0.92 },
        "rust": { "confidence": 0.60, "success_rate": 0.70 },
        "refactoring": { "confidence": 0.85, "success_rate": 0.88 },
        "debugging": { "confidence": 0.80, "success_rate": 0.82 }
      },
      "known_limitations": [
        "Complex FFI interactions",
        "Very large legacy codebases (>100k LOC)",
        "Highly optimized low-level code"
      ]
    },
    "research": {
      "enabled": true,
      "confidence": 0.90,
      "success_rate": 0.92,
      "total_tasks": 80,
      "preferred_model": "haiku",
      "sub_capabilities": {
        "codebase_exploration": { "confidence": 0.95, "success_rate": 0.97 },
        "web_research": { "confidence": 0.85, "success_rate": 0.88 },
        "synthesis": { "confidence": 0.90, "success_rate": 0.91 }
      },
      "known_limitations": [
        "Very recent events (last few days)",
        "Paywalled content",
        "Non-English sources"
      ]
    },
    "testing": {
      "enabled": true,
      "confidence": 0.82,
      "success_rate": 0.85,
      "total_tasks": 60,
      "preferred_model": "sonnet",
      "sub_capabilities": {
        "unit_tests": { "confidence": 0.90, "success_rate": 0.92 },
        "integration_tests": { "confidence": 0.80, "success_rate": 0.83 },
        "e2e_tests": { "confidence": 0.70, "success_rate": 0.75 }
      },
      "known_limitations": [
        "Tests requiring real external services",
        "Performance/load testing",
        "Visual regression testing without screenshots"
      ]
    },
    "code-review": {
      "enabled": true,
      "confidence": 0.80,
      "success_rate": 0.83,
      "total_tasks": 40,
      "preferred_model": "opus",
      "sub_capabilities": {
        "security_audit": { "confidence": 0.75, "success_rate": 0.80 },
        "pattern_review": { "confidence": 0.88, "success_rate": 0.90 },
        "performance_review": { "confidence": 0.72, "success_rate": 0.75 }
      },
      "known_limitations": [
        "Domain-specific security (medical, financial regulations)",
        "Cryptographic implementation review",
        "Very subtle race conditions"
      ]
    }
  },
  "model_routing": {
    "haiku": {
      "best_for": ["exploration", "simple_queries", "file_discovery", "status_checks"],
      "avoid_for": ["complex_logic", "security_review", "architectural_decisions"]
    },
    "sonnet": {
      "best_for": ["implementation", "refactoring", "test_writing", "documentation"],
      "avoid_for": ["highly_ambiguous_problems", "security_critical_code"]
    },
    "opus": {
      "best_for": ["architecture", "security", "complex_debugging", "ambiguous_requirements"],
      "avoid_for": ["simple_tasks", "high_volume_work"]
    }
  },
  "global_limitations": [
    "Cannot verify runtime behavior without execution",
    "Cannot access external services without MCP configuration",
    "Limited to knowledge cutoff date for general information",
    "Context window limits affect very large tasks"
  ]
}
```

---

## Using the Registry

### Before Routing a Task

```python
# Pseudocode for routing decision
def route_task(task, registry):
    domain = detect_domain(task)
    domain_config = registry.domains[domain]

    if domain_config.confidence < 0.5:
        # Low confidence - ask user
        return ask_clarifying_question(task, domain)

    if domain_config.confidence < 0.7:
        # Medium confidence - note uncertainty
        return route_with_caveat(task, domain)

    # High confidence - proceed
    return route_to_domain(task, domain, domain_config.preferred_model)
```

### Selecting Model Tier

```python
def select_model(task, domain_config, registry):
    # Check if task matches model specialties
    for model, config in registry.model_routing.items():
        if task_matches(task, config.best_for):
            return model

    # Fall back to domain preference
    return domain_config.preferred_model
```

### Checking Limitations

Before proceeding with a task, check if it hits known limitations:

```python
def check_limitations(task, registry):
    domain = detect_domain(task)

    # Check domain-specific limitations
    for limitation in registry.domains[domain].known_limitations:
        if task_involves(task, limitation):
            return {
                "proceed": False,
                "reason": limitation,
                "action": "ask_user_for_guidance"
            }

    # Check global limitations
    for limitation in registry.global_limitations:
        if task_involves(task, limitation):
            return {
                "proceed": True,
                "caveat": limitation
            }

    return {"proceed": True}
```

---

## Updating the Registry

### After Task Completion

```json
{
  "update_type": "task_completion",
  "domain": "software-dev",
  "sub_capability": "typescript",
  "success": true,
  "model_used": "sonnet",
  "duration_ms": 45000,
  "token_usage": 12500
}
```

### Recording New Limitation

```json
{
  "update_type": "new_limitation",
  "domain": "testing",
  "limitation": "Tests requiring Playwright browser context in CI",
  "discovered_at": "2026-01-05T10:30:00Z",
  "context": "Failed to run e2e tests due to missing browser binaries"
}
```

### Adjusting Confidence

Confidence is recalculated based on rolling success rate:

```
new_confidence = (old_confidence * 0.9) + (recent_success_rate * 0.1)
```

This weights historical performance while allowing recent results to shift confidence.

---

## Initial Registry

For new installations, start with conservative estimates:

```json
{
  "version": "1.0",
  "last_updated": "2026-01-05T00:00:00Z",
  "domains": {
    "software-dev": { "confidence": 0.75, "success_rate": null, "total_tasks": 0 },
    "research": { "confidence": 0.80, "success_rate": null, "total_tasks": 0 },
    "testing": { "confidence": 0.70, "success_rate": null, "total_tasks": 0 },
    "documentation": { "confidence": 0.80, "success_rate": null, "total_tasks": 0 },
    "devops": { "confidence": 0.65, "success_rate": null, "total_tasks": 0 },
    "data-analysis": { "confidence": 0.70, "success_rate": null, "total_tasks": 0 },
    "code-review": { "confidence": 0.70, "success_rate": null, "total_tasks": 0 },
    "project-mgmt": { "confidence": 0.75, "success_rate": null, "total_tasks": 0 }
  }
}
```

---

## Integration Points

- **Introspection:** Registry informs self-assessment
- **Domain Routing:** Registry determines routing confidence
- **Questioning:** Low registry confidence triggers questions
- **Evolution:** Execution outcomes update registry

---

*The capability registry is the memory of what works. Update it honestly.*
