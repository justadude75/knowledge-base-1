---
name: specialized-agents
description: Collection of specialized agents for specific development tasks
---

# Specialized Agents

These agents provide focused expertise for specific tasks. Each can be invoked directly or through the swarm system.

## Available Agents

| Agent | Domain | Model | Purpose |
|-------|--------|-------|---------|
| code-architecture-reviewer | code-review | Sonnet | Review code for architectural consistency |
| code-refactor-master | software-dev | Opus | Plan and execute refactoring |
| documentation-architect | documentation | Sonnet | Generate comprehensive documentation |
| frontend-error-fixer | software-dev | Sonnet | Debug frontend errors |
| plan-reviewer | project-mgmt | Opus | Review development plans |
| refactor-planner | software-dev | Sonnet | Create refactoring strategies |
| web-research-specialist | research | Sonnet | Research technical issues online |
| auth-route-tester | testing | Sonnet | Test authenticated endpoints |
| auth-route-debugger | software-dev | Sonnet | Debug authentication issues |
| auto-error-resolver | software-dev | Sonnet | Auto-fix TypeScript errors |

## Invocation

### Direct Invocation
```
Use the [agent-name] agent to [task description]
```

### Via Swarm
Agents are automatically selected based on task domain and type when using `/swarm`.

## Agent Files

Each agent has detailed instructions in:
- `agents/[agent-name].md`
