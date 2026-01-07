# Meta-Orchestrator Portability Guide

This document describes how to deploy the `.claude` meta-orchestrator system to any repository.

## Quick Start

1. Copy the entire `.claude/` folder to your target repository root
2. Run `npm install` in `.claude/hooks/`
3. Compile TypeScript: `npx tsc` in `.claude/hooks/`
4. Start using Claude Code - hooks activate automatically

## Directory Structure

```
.claude/
├── settings.json           # Claude Code configuration (required)
├── settings.local.json     # Local overrides (optional, gitignored)
├── PORTABLE.md             # This file
│
├── hooks/                  # Hook implementations (required)
│   ├── package.json        # Dependencies
│   ├── tsconfig.json       # TypeScript config
│   ├── *.ts                # Hook source files
│   ├── lib/                # Shared utilities
│   ├── dist/               # Compiled JS (generated)
│   └── node_modules/       # Dependencies (generated)
│
├── skills/                 # Skill definitions (required)
│   ├── skill-rules.json    # Activation triggers
│   ├── meta-orchestrator/  # Main orchestrator skill
│   ├── swarm/              # Swarm coordination skill
│   ├── evolution/          # Evolution tracking skill
│   ├── domains/            # Domain sub-orchestrators
│   └── agents/             # Specialized agent skills
│
└── orchestrator-state/     # Runtime state (auto-created)
    ├── sessions/           # Session tracking
    ├── checkpoints/        # Checkpoint history
    ├── metrics/            # Performance metrics
    ├── capabilities/       # Capability registry
    ├── memory/             # Semantic memory
    ├── recovery/           # Recovery points
    ├── browser/            # Browser session state
    ├── lifecycle/          # Agent lifecycle tracking
    └── webhooks/           # Webhook registry
```

## Dependencies

**Required Node.js packages** (installed via `npm install` in `.claude/hooks/`):

| Package | Purpose |
|---------|---------|
| `uuid` | Generate unique IDs |
| `typescript` | TypeScript compiler |
| `@types/node` | Node.js type definitions |
| `@xenova/transformers` | Local embeddings for semantic memory |
| `playwright` | Browser automation |

## Files to Include (Git)

**Always include:**
- `.claude/settings.json`
- `.claude/hooks/package.json`
- `.claude/hooks/tsconfig.json`
- `.claude/hooks/*.ts`
- `.claude/hooks/lib/**/*.ts`
- `.claude/skills/**/*.md`
- `.claude/skills/**/*.json`

**Optionally include:**
- `.claude/orchestrator-state/capabilities/registry.json` (capability baseline)
- `.claude/orchestrator-state/memory/index.json` (if sharing learned patterns)

**Exclude (gitignore):**
```gitignore
.claude/hooks/node_modules/
.claude/hooks/dist/
.claude/orchestrator-state/sessions/
.claude/orchestrator-state/checkpoints/
.claude/orchestrator-state/metrics/history/
.claude/orchestrator-state/browser/sessions/
.claude/orchestrator-state/browser/auth/
.claude/orchestrator-state/recovery/
.claude/settings.local.json
```

## Initial State Files

These files provide sensible defaults and will be auto-created if missing:

### capabilities/registry.json
```json
{
  "version": "1.0",
  "last_updated": "2026-01-05T00:00:00.000Z",
  "domains": {
    "software-dev": { "confidence": 0.75, "preferred_model": "sonnet", "total_tasks": 0, "success_rate": null },
    "research": { "confidence": 0.7, "preferred_model": "haiku", "total_tasks": 0, "success_rate": null },
    "testing": { "confidence": 0.7, "preferred_model": "sonnet", "total_tasks": 0, "success_rate": null },
    "documentation": { "confidence": 0.75, "preferred_model": "sonnet", "total_tasks": 0, "success_rate": null },
    "devops": { "confidence": 0.65, "preferred_model": "sonnet", "total_tasks": 0, "success_rate": null },
    "code-review": { "confidence": 0.8, "preferred_model": "opus", "total_tasks": 0, "success_rate": null },
    "data-analysis": { "confidence": 0.6, "preferred_model": "sonnet", "total_tasks": 0, "success_rate": null },
    "project-mgmt": { "confidence": 0.5, "preferred_model": "haiku", "total_tasks": 0, "success_rate": null },
    "browser-testing": { "confidence": 0.6, "preferred_model": "sonnet", "total_tasks": 0, "success_rate": null }
  }
}
```

### memory/index.json
```json
{
  "version": "1.0",
  "last_updated": null,
  "total_entries": 0,
  "entries_by_type": {}
}
```

## Path Resolution

All paths are resolved relative to `process.cwd()` (the repository root where Claude Code runs). Key patterns:

```typescript
// State root - always relative to working directory
const STATE_ROOT = path.join(process.cwd(), '.claude', 'orchestrator-state');

// Directories auto-created when needed
function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}
```

## Hook Configuration

Hooks in `settings.json` use relative paths from repository root:

```json
{
  "hooks": {
    "UserPromptSubmit": [{
      "hooks": [{
        "type": "command",
        "command": "node .claude/hooks/dist/domain-router.js",
        "timeout": 30
      }]
    }]
  }
}
```

## Features Included

### Domain Routing
Automatically detects task domains (software-dev, research, testing, etc.) and routes to appropriate sub-orchestrators.

### Checkpoint System
Creates approval checkpoints for destructive actions, phase transitions, and low-confidence decisions.

### Evolution & Learning
Tracks success/failure metrics per domain, detects patterns, and updates capability confidence over time.

### Semantic Memory
Stores experiences with vector embeddings for similarity-based retrieval of past solutions.

### Browser Automation
Claude-directed browser navigation with screenshot capture, element analysis, and visual regression testing.

### Swarm Coordination
Decompose complex tasks into parallel work units executed by spawned agents.

### Specialized Agents
10 purpose-built agents for specific tasks:
- `auto-error-resolver` - Fix TypeScript errors
- `auth-route-debugger` - Debug auth issues
- `auth-route-tester` - Test authenticated routes
- `code-architecture-reviewer` - Review architecture
- `code-refactor-master` - Execute refactoring
- `documentation-architect` - Design docs systems
- `frontend-error-fixer` - Fix React/frontend errors
- `plan-reviewer` - Review implementation plans
- `refactor-planner` - Plan safe refactoring
- `web-research-specialist` - Research technical issues

## Verification

After setup, verify the system works:

```bash
# 1. Compile TypeScript
cd .claude/hooks && npx tsc

# 2. Test domain router
node .claude/hooks/dist/domain-router.js <<< '{"prompt":"fix typescript errors"}'

# 3. Check capability registry exists
cat .claude/orchestrator-state/capabilities/registry.json
```

## Troubleshooting

### "Cannot find module" errors
Run `npm install` in `.claude/hooks/` directory.

### Hooks not executing
- Verify `settings.json` hook paths point to `dist/` (compiled JS)
- Run `npx tsc` to compile TypeScript

### State directories not created
Check write permissions. Directories are auto-created with `recursive: true`.

### Playwright errors
Install browsers: `npx playwright install chromium`
