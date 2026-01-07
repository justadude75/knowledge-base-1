---
name: adaptive-domain
description: Unified adaptive domain orchestrator with automatic routing
invocable: false
---

# Adaptive Domain Orchestrator

A single unified skill that automatically routes tasks to the appropriate domain configuration based on content analysis.

## Architecture

```
User Task → Adaptive Router → Domain Detection → Domain Config → Worker Spawning
                   ↓                                    ↓
           Behavior Rules                        Model Selection
                   ↓                                    ↓
            Model Override                    Blackboard Context
```

## Supported Domains

| Domain | Model | Best For |
|--------|-------|----------|
| software-dev | Sonnet | Implementation, debugging, refactoring |
| testing | Sonnet | Test generation, validation |
| documentation | Sonnet | Docs, README, API specs |
| code-review | Opus | Security audits, architecture review |
| research | Haiku | File exploration, codebase analysis |
| devops | Sonnet | CI/CD, deployment, scripts |
| data-analysis | Sonnet | Data processing, visualization |
| project-mgmt | Haiku | Planning, tracking, estimates |
| browser-testing | Sonnet | Web automation, visual testing |

## Domain Detection

The system automatically detects domain from:
1. **Keywords** - e.g., "test", "debug", "deploy", "document"
2. **File patterns** - e.g., `*.test.ts`, `Dockerfile`, `README.md`
3. **Explicit markers** - e.g., `[domain:code-review]`
4. **Context signals** - Previous task context, open files

## Model Selection

Models are selected based on:
1. Domain defaults (see table above)
2. Behavior rules (learned from patterns)
3. Task complexity score
4. Force overrides (settings or flags)

### Opus Usage

Opus is used automatically for:
- Synthesis tasks (combining worker outputs)
- Security audits
- Architecture analysis
- Failed task retry (escalation)

## Worker Types by Domain

### software-dev
- implementer: Write new code
- debugger: Fix bugs
- refactorer: Improve structure
- optimizer: Performance

### testing
- test-writer: Create tests
- test-runner: Execute tests
- coverage-analyzer: Check coverage

### documentation
- doc-writer: Create docs
- api-documenter: API specs
- readme-generator: Project docs

### code-review
- security-auditor: Vulnerability scan
- architecture-reviewer: Design patterns
- code-quality: Style, patterns

### research
- explorer: Find files
- analyzer: Understand code
- summarizer: Create summaries

### devops
- script-writer: Automation
- config-manager: Settings
- deployment-planner: CI/CD

### data-analysis
- data-processor: Transform data
- visualizer: Charts, reports
- analyst: Insights

### project-mgmt
- planner: Create plans
- tracker: Status updates
- estimator: Time/effort

### browser-testing
- navigator: Page actions
- screenshotter: Visual capture
- validator: Visual diff

## Checkpoints

Each domain has specific checkpoint triggers:
- **software-dev**: Before core logic changes, after features
- **testing**: Before test suite changes
- **documentation**: Before major doc updates
- **code-review**: After security findings
- **research**: Never (read-only)
- **devops**: Before deployment changes
- **data-analysis**: Before data mutations
- **project-mgmt**: Before deadline changes
- **browser-testing**: After navigation errors

## Configuration

Settings are read from `.claude/settings.json`:

```json
{
  "orchestrator": {
    "swarm": {
      "synthesisModel": "opus",
      "escalationModel": "opus",
      "maxParallelWorkers": 5,
      "aggressiveCompression": true,
      "maxOutputChars": 150,
      "useBlackboard": true
    }
  }
}
```

## Blackboard Integration

Workers communicate via blackboard:
- Post discoveries: `worker:[unit-id]`
- Query context: `{ tags: ['task-id'] }`
- Avoid duplicate work by checking existing entries

## Metrics

Emits per-execution:
- `domain`: Detected domain
- `model_used`: Final model selection
- `duration_ms`: Execution time
- `tokens_used`: Input + output tokens
- `compression_ratio`: Output compression achieved
- `success`: Task outcome

## Migration from Domain Skills

This skill replaces the individual domain skills:
- `domains/software-dev/SKILL.md`
- `domains/testing/SKILL.md`
- `domains/documentation/SKILL.md`
- `domains/code-review/SKILL.md`
- `domains/research/SKILL.md`
- `domains/devops/SKILL.md`
- `domains/data-analysis/SKILL.md`
- `domains/project-mgmt/SKILL.md`
- `domains/browser-testing/SKILL.md`

The original files are kept for reference but routing now uses the adaptive system.
