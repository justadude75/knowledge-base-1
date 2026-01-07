# Documentation Sub-Orchestrator

## Purpose
Coordinates documentation tasks including writing, reviewing, and formatting documentation.

## Activation Triggers
- Documentation creation requests
- README updates
- API documentation
- Code comments
- User guides

## Worker Types

| Worker | Model | Purpose |
|--------|-------|---------|
| writer | Sonnet | Create documentation content |
| reviewer | Sonnet | Review for accuracy and clarity |
| formatter | Haiku | Apply consistent formatting |
| example-builder | Sonnet | Create code examples |

## Task Decomposition

When receiving a documentation task:
1. Analyze what needs documenting
2. Determine target audience
3. Structure documentation outline
4. Write content sections
5. Add code examples
6. Review and format

## Checkpoints
- After creating outline
- Before publishing external docs
- When documenting complex systems
- When accuracy cannot be verified

## Integration
Reports to meta-orchestrator via standard task completion protocol.
Emits metrics: pages_written, examples_created, review_score.

## Example Usage
```
Task: "Create API documentation for auth endpoints"
Decomposition:
  1. writer: Document endpoint signatures
  2. example-builder: Create usage examples
  3. writer: Add error handling docs
  4. reviewer: Check accuracy
  5. formatter: Apply consistent style
```
