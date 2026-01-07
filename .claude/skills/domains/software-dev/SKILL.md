# Software Development Sub-Orchestrator

## Purpose
Coordinates software development tasks including implementation, debugging, and refactoring.

## Activation Triggers
- Code implementation requests
- Bug fixes and debugging
- Refactoring tasks
- Feature development
- API development

## Worker Types

| Worker | Model | Purpose |
|--------|-------|---------|
| implementer | Sonnet | Write new code and features |
| debugger | Sonnet | Identify and fix bugs |
| refactorer | Sonnet | Improve code structure |
| optimizer | Sonnet | Performance improvements |

## Task Decomposition

When receiving a software development task:
1. Analyze requirements and existing code
2. Break into atomic implementation units
3. Identify dependencies between units
4. Assign appropriate worker types
5. Execute with checkpoints at milestones

## Checkpoints
- Before modifying core business logic
- After implementing major features
- Before destructive refactoring
- When confidence < 70%

## Integration
Reports to meta-orchestrator via standard task completion protocol.
Emits metrics: lines_changed, files_modified, tests_passed, complexity_delta.

## Example Usage
```
Task: "Add user authentication to the API"
Decomposition:
  1. implementer: Create auth middleware
  2. implementer: Add login/logout endpoints
  3. implementer: Add session management
  4. debugger: Verify auth flow
  5. refactorer: Clean up existing code
```
