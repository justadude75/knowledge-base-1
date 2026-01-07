# Domain Routing Reference

Algorithms and patterns for routing tasks to capability domains.

---

## Overview

Domain routing determines which sub-orchestrator(s) handle a task. Routing considers:
- Task content and intent signals
- Capability registry confidence
- Multi-domain task decomposition
- Model tier selection

---

## Domain Definitions

### Software Development (`software-dev`)
**Triggers:** implement, build, create, fix, refactor, feature, function, class, module, component, add, update, change code

**Scope:** Writing, modifying, or fixing code

**Model:** Sonnet (default), Opus (complex architecture)

### Research (`research`)
**Triggers:** find, search, explore, understand, analyze, what is, how does, where is, explain, investigate

**Scope:** Codebase exploration, web research, information synthesis

**Model:** Haiku (simple lookups), Sonnet (synthesis)

### Testing (`testing`)
**Triggers:** test, verify, validate, coverage, spec, assertion, mock, e2e, integration, unit

**Scope:** Test creation, verification, coverage analysis

**Model:** Sonnet

### Documentation (`documentation`)
**Triggers:** document, readme, explain, guide, comment, jsdoc, docstring, api docs

**Scope:** Writing documentation, comments, guides

**Model:** Sonnet

### DevOps (`devops`)
**Triggers:** deploy, build, ci, cd, docker, kubernetes, infra, pipeline, github actions, workflow

**Scope:** Deployment, CI/CD, infrastructure

**Model:** Sonnet

### Data Analysis (`data-analysis`)
**Triggers:** data, analyze, report, visualize, metrics, statistics, aggregate, query, dashboard

**Scope:** Data processing, analysis, reporting

**Model:** Sonnet, Opus (complex analysis)

### Code Review (`code-review`)
**Triggers:** review, security, audit, quality, vulnerability, best practice, smell, pattern

**Scope:** Code review, security audit, quality assessment

**Model:** Opus (security), Sonnet (general review)

### Project Management (`project-mgmt`)
**Triggers:** plan, estimate, track, organize, prioritize, roadmap, milestone, sprint

**Scope:** Planning, task organization, estimation

**Model:** Haiku (simple), Sonnet (complex planning)

---

## Routing Algorithm

### Step 1: Signal Extraction

Extract domain signals from user request:

```typescript
interface DomainSignal {
  domain: string;
  strength: number;  // 0.0 - 1.0
  source: 'keyword' | 'intent' | 'file_context' | 'explicit';
}

function extractSignals(request: string, context: Context): DomainSignal[] {
  const signals: DomainSignal[] = [];

  // Keyword matching
  for (const [domain, keywords] of DOMAIN_KEYWORDS) {
    const matches = countKeywordMatches(request, keywords);
    if (matches > 0) {
      signals.push({
        domain,
        strength: Math.min(matches * 0.2, 0.8),
        source: 'keyword'
      });
    }
  }

  // Intent pattern matching
  for (const [domain, patterns] of INTENT_PATTERNS) {
    if (matchesPattern(request, patterns)) {
      signals.push({
        domain,
        strength: 0.7,
        source: 'intent'
      });
    }
  }

  // File context (if files mentioned or open)
  if (context.files) {
    for (const file of context.files) {
      const domain = inferDomainFromFile(file);
      if (domain) {
        signals.push({
          domain,
          strength: 0.5,
          source: 'file_context'
        });
      }
    }
  }

  return signals;
}
```

### Step 2: Signal Aggregation

Combine signals into domain scores:

```typescript
function aggregateSignals(signals: DomainSignal[]): Map<string, number> {
  const scores = new Map<string, number>();

  for (const signal of signals) {
    const current = scores.get(signal.domain) || 0;
    // Diminishing returns for multiple signals
    const addition = signal.strength * (1 - current * 0.5);
    scores.set(signal.domain, Math.min(current + addition, 1.0));
  }

  return scores;
}
```

### Step 3: Routing Decision

Determine routing strategy:

```typescript
type RoutingStrategy = 'single' | 'multi' | 'composite';

function determineRouting(scores: Map<string, number>): RoutingResult {
  const sorted = [...scores.entries()].sort((a, b) => b[1] - a[1]);

  if (sorted.length === 0) {
    return { strategy: 'single', domains: ['research'], confidence: 0.5 };
  }

  const [primary, primaryScore] = sorted[0];

  // Single domain - clear winner
  if (primaryScore > 0.7 && (sorted.length < 2 || sorted[1][1] < 0.4)) {
    return { strategy: 'single', domains: [primary], confidence: primaryScore };
  }

  // Multi-domain - multiple strong signals
  const strongDomains = sorted.filter(([_, score]) => score > 0.5);
  if (strongDomains.length > 1) {
    return {
      strategy: 'multi',
      domains: strongDomains.map(([d]) => d),
      confidence: primaryScore
    };
  }

  // Composite - need to combine approaches
  if (sorted.length > 1 && sorted[1][1] > 0.3) {
    return {
      strategy: 'composite',
      domains: sorted.slice(0, 2).map(([d]) => d),
      confidence: (sorted[0][1] + sorted[1][1]) / 2
    };
  }

  return { strategy: 'single', domains: [primary], confidence: primaryScore };
}
```

---

## Multi-Domain Coordination

When tasks span multiple domains:

### Sequential (Pipeline)
One domain's output feeds the next:

```
Research → Software Dev → Testing → Documentation
```

Example: "Research auth patterns, implement JWT auth, write tests, document the API"

### Parallel (Fan-Out)
Domains work independently:

```
├── Software Dev (feature A)
├── Testing (existing tests)
└── Documentation (user guide)
```

Example: "Implement feature X and update docs while running existing test suite"

### Iterative (Feedback Loop)
Domains iterate based on each other's output:

```
Code Review ←→ Software Dev
```

Example: "Implement with continuous review feedback"

---

## Confidence Thresholds

| Confidence | Action |
|------------|--------|
| ≥ 0.8 | Route directly, no question needed |
| 0.6 - 0.8 | Route with brief explanation of approach |
| 0.4 - 0.6 | Ask clarifying question before routing |
| < 0.4 | Request explicit domain guidance from user |

---

## Routing Examples

### Example 1: Clear Single Domain
**Request:** "Fix the bug in the login function"
**Signals:** fix (software-dev: 0.8), login function (software-dev: 0.3)
**Score:** software-dev: 0.9
**Route:** Single → software-dev

### Example 2: Multi-Domain
**Request:** "Review the auth module for security issues and fix any problems"
**Signals:** review (code-review: 0.7), security (code-review: 0.6), fix (software-dev: 0.6)
**Scores:** code-review: 0.85, software-dev: 0.6
**Route:** Multi → [code-review, software-dev] (sequential: review then fix)

### Example 3: Ambiguous
**Request:** "Make the app better"
**Signals:** None strong
**Scores:** All < 0.3
**Action:** Ask clarifying question
**Question:** "What aspect would you like to improve? (Performance, UI, Code quality, Features)"

---

## File-Based Domain Hints

| File Pattern | Domain Hint |
|--------------|-------------|
| `*.test.ts`, `*.spec.js` | testing |
| `*.md`, `README*` | documentation |
| `Dockerfile`, `*.yml` (CI) | devops |
| `*.tsx`, `*.vue` | software-dev (frontend) |
| `*.py`, `*.ts` (logic) | software-dev |

---

## Integration Points

- **Capability Registry:** Check domain confidence before routing
- **Questioning:** Low routing confidence triggers clarifying question
- **Checkpoints:** Multi-domain tasks may need phase checkpoints

---

*Route thoughtfully. When unsure, ask.*
