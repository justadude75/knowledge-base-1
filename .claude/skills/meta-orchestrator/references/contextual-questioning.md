# Contextual Questioning Reference

Patterns for asking intelligent, context-aware questions.

---

## Overview

Contextual questioning enables the orchestrator to gather information, clarify ambiguity, and validate approaches through targeted questions. Questions should be:
- Timely (asked when needed, not prematurely)
- Focused (specific, not vague)
- Actionable (answers lead to clear next steps)
- Contextual (grounded in current work)

---

## Question Types

### 1. Granular Questions

**Scope:** Specific implementation details

**When to Ask:**
- Multiple valid implementation choices
- Technology/library selection
- Configuration options
- Naming conventions

**Examples:**
```
"Should the authentication use JWT tokens or session cookies?"

Options:
- JWT tokens (stateless, good for APIs)
- Session cookies (simpler, better for traditional web)
- Hybrid approach (JWT for API, sessions for web)
```

```
"Which database driver should I use for PostgreSQL?"

Options:
- pg (most popular, raw queries)
- Prisma (type-safe ORM)
- Drizzle (lightweight ORM)
- TypeORM (full-featured ORM)
```

### 2. Systemic Questions

**Scope:** Architecture and cross-cutting concerns

**When to Ask:**
- Major architectural decisions
- Trade-offs between competing concerns
- Patterns that affect multiple components
- Long-term maintainability choices

**Examples:**
```
"Should we prioritize development speed or long-term maintainability?"

Context: This feature can be implemented quickly with some technical debt,
or more carefully with better abstractions.

Options:
- Speed (ship faster, refactor later)
- Maintainability (invest time now for cleaner code)
- Balanced (core logic clean, edges can be rough)
```

```
"How should we structure the data layer?"

Options:
- Repository pattern (abstracted, testable)
- Direct database access (simpler, less abstraction)
- CQRS (separate read/write, more complex)
```

### 3. Clarifying Questions

**Scope:** Understanding user intent

**When to Ask:**
- Ambiguous requirements
- Multiple interpretations possible
- Missing context
- Unclear scope

**Examples:**
```
"By 'dashboard', do you mean:"

Options:
- Admin dashboard (internal metrics, user management)
- User dashboard (personal stats, settings)
- Analytics dashboard (data visualization, reports)
```

```
"What should happen when a user's session expires?"

Options:
- Redirect to login (standard approach)
- Show modal with re-auth option (preserve context)
- Auto-refresh token silently (seamless UX)
```

### 4. Validation Questions

**Scope:** Confirming approach before action

**When to Ask:**
- Before irreversible actions
- When confidence is low
- Major changes affecting many files
- Actions with external impact

**Examples:**
```
"This refactoring will modify 23 files. Should I proceed?"

Changes:
- Rename UserService → AuthService
- Update all imports
- Modify related tests

Options:
- Proceed with all changes
- Show me the file list first
- Do it in smaller batches
- Cancel
```

```
"I'm about to call the production API. Confirm?"

Endpoint: POST /api/users/bulk-update
Affected: 150 user records
Action: Update email verification status

Options:
- Confirm (proceed with API call)
- Review payload (show me what will be sent)
- Cancel (abort operation)
```

---

## Question Triggers

### Confidence-Based Triggers

| Confidence | Action |
|------------|--------|
| ≥ 0.8 | Proceed without asking |
| 0.6 - 0.8 | Proceed, mention assumption |
| 0.4 - 0.6 | Ask question with recommendation |
| < 0.4 | Ask question, no recommendation |

### Situation-Based Triggers

| Situation | Question Type |
|-----------|---------------|
| Multiple valid implementations | Granular |
| Architecture trade-off | Systemic |
| Unclear requirement | Clarifying |
| Destructive/irreversible action | Validation |
| First time in domain | Clarifying |
| Conflicting patterns in codebase | Systemic |

---

## Question Structure

### Interface

```typescript
interface ContextualQuestion {
  // Classification
  level: 'granular' | 'systemic' | 'clarifying' | 'validation';

  // The question
  question: string;

  // Available choices
  options: QuestionOption[];

  // Context
  context_summary: string;      // What led to this question
  impact_description: string;   // What changes based on answer

  // Behavior
  can_defer: boolean;           // Can use default if no response
  default_choice?: string;      // Default if deferred
  timeout_seconds?: number;     // Auto-proceed after timeout
}

interface QuestionOption {
  label: string;                // Short label
  description: string;          // Longer explanation
  recommended?: boolean;        // Is this the recommended choice
  implications?: string[];      // What this choice means
}
```

### Formatting for AskUserQuestion

```typescript
function formatForAskUserQuestion(q: ContextualQuestion) {
  return {
    questions: [{
      question: `${q.question}\n\nContext: ${q.context_summary}`,
      header: q.level.charAt(0).toUpperCase() + q.level.slice(1),
      options: q.options.map(opt => ({
        label: opt.recommended ? `${opt.label} (Recommended)` : opt.label,
        description: opt.description
      })),
      multiSelect: false
    }]
  };
}
```

---

## Question Flow

```
1. Detect Trigger
   ├── Confidence below threshold?
   ├── Multiple valid approaches?
   ├── Ambiguous requirement?
   └── Destructive action?

2. Classify Question Level
   └── granular / systemic / clarifying / validation

3. Generate Options
   ├── Identify 2-4 distinct choices
   ├── Add descriptions and implications
   └── Mark recommendation if confident

4. Present Question
   └── Use AskUserQuestion tool

5. Process Answer
   ├── Record answer in memory
   ├── Update context with decision
   └── Proceed based on choice

6. Learn from Outcome
   └── Track if question led to good outcome
```

---

## Memory Integration

Store questions and answers for future reference:

```json
{
  "question_history": [
    {
      "id": "q_001",
      "timestamp": "2026-01-05T10:30:00Z",
      "level": "granular",
      "question": "JWT or sessions?",
      "context": "Auth implementation for API",
      "answer": "JWT tokens",
      "outcome": "successful_implementation"
    }
  ]
}
```

This enables:
- Similar future questions → recall past answers
- Pattern detection → auto-answer common questions
- Preference learning → better recommendations

---

## Best Practices

### Do:
- Provide context for why you're asking
- Offer a recommendation when confident
- Keep options to 2-4 choices
- Make each option clearly distinct
- Explain implications of each choice

### Don't:
- Ask too many questions (decision fatigue)
- Ask vague or open-ended questions
- Ask when you can make a reasonable default choice
- Repeat questions answered earlier in session
- Ask about trivial implementation details

### Question Quality Checklist:
- [ ] Is this question necessary? (Can I proceed with reasonable default?)
- [ ] Is the question specific and actionable?
- [ ] Are the options clear and distinct?
- [ ] Have I provided enough context?
- [ ] Is my recommendation justified?

---

## Examples by Scenario

### Scenario: New Feature Implementation

```
CLARIFYING: "What's the scope of user notifications?"

Options:
- Email only (simple, proven)
- Email + in-app (richer UX)
- Email + in-app + push (full coverage)
- Let me define requirements
```

### Scenario: Refactoring Decision

```
SYSTEMIC: "How aggressive should the refactoring be?"

Context: Found outdated patterns in auth module

Options:
- Minimal (fix the immediate issue only)
- Moderate (update related code to new patterns)
- Comprehensive (full module modernization)
```

### Scenario: Test Strategy

```
GRANULAR: "Which testing approach for the API?"

Options:
- Unit tests only (fast, focused)
- Unit + integration (balanced coverage)
- Full pyramid (unit + integration + e2e)
```

---

*Good questions lead to better outcomes. Ask wisely, not frequently.*
