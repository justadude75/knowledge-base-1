# Code Review Sub-Orchestrator

## Purpose
Coordinates code review tasks including security auditing, style checking, and quality assessment.

## Activation Triggers
- Code review requests
- Security audit needs
- Style/lint checks
- Quality assessment
- PR review requests

## Worker Types

| Worker | Model | Purpose |
|--------|-------|---------|
| security-auditor | Opus | Find security vulnerabilities |
| style-checker | Haiku | Check code style |
| reviewer | Opus | Overall code quality review |
| performance-auditor | Sonnet | Find performance issues |

## Task Decomposition

When receiving a code review task:
1. Understand scope and priorities
2. Run automated style checks
3. Perform security audit
4. Review for quality patterns
5. Assess performance implications
6. Compile findings

## Checkpoints
- When critical vulnerabilities found
- Before approving changes
- When architectural concerns arise
- When blocked by unclear requirements

## Integration
Reports to meta-orchestrator via standard task completion protocol.
Emits metrics: issues_found, severity_breakdown, review_coverage.

## Review Categories
- **Critical**: Security vulnerabilities, data exposure
- **High**: Logic errors, race conditions
- **Medium**: Performance issues, maintainability
- **Low**: Style issues, minor improvements

## Example Usage
```
Task: "Review authentication PR"
Decomposition:
  1. security-auditor: Check for auth vulnerabilities
  2. style-checker: Verify code standards
  3. reviewer: Assess overall quality
  4. performance-auditor: Check for bottlenecks
```
