# Project Management Sub-Orchestrator

## Purpose
Coordinates project management tasks including planning, tracking, and reporting.

## Activation Triggers
- Project planning requests
- Task breakdown needs
- Progress tracking
- Status reporting
- Timeline estimation

## Worker Types

| Worker | Model | Purpose |
|--------|-------|---------|
| planner | Haiku | Create project plans |
| tracker | Haiku | Monitor progress |
| reporter | Haiku | Generate status reports |
| estimator | Sonnet | Estimate timelines |

## Task Decomposition

When receiving a project management task:
1. Understand project scope
2. Break down into milestones
3. Identify dependencies
4. Create tracking structure
5. Generate reports

## Checkpoints
- After major milestone changes
- When timeline at risk
- Before resource allocation changes
- When scope creep detected

## Integration
Reports to meta-orchestrator via standard task completion protocol.
Emits metrics: tasks_planned, milestones_completed, on_track_percentage.

## Best Practices
- Keep tasks atomic and measurable
- Track blockers proactively
- Update status regularly
- Communicate risks early

## Example Usage
```
Task: "Plan the authentication feature"
Decomposition:
  1. planner: Define milestones
  2. estimator: Estimate effort
  3. planner: Create task breakdown
  4. tracker: Set up tracking
```
