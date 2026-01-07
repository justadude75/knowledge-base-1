# Testing Sub-Orchestrator

## Purpose
Coordinates testing activities including test creation, execution, and coverage analysis.

## Activation Triggers
- Test writing requests
- Test execution commands
- Coverage analysis needs
- Test refactoring
- Integration test setup

## Worker Types

| Worker | Model | Purpose |
|--------|-------|---------|
| test-writer | Sonnet | Create test cases |
| verifier | Sonnet | Run and analyze tests |
| coverage-analyzer | Haiku | Assess code coverage |
| fixture-builder | Haiku | Create test data/mocks |

## Task Decomposition

When receiving a testing task:
1. Analyze code to be tested
2. Identify test scenarios and edge cases
3. Create test fixtures and mocks
4. Write test cases
5. Execute and verify results
6. Analyze coverage gaps

## Checkpoints
- Before running destructive tests
- After test failures
- When coverage < target threshold
- Before committing test changes

## Integration
Reports to meta-orchestrator via standard task completion protocol.
Emits metrics: tests_created, tests_passed, coverage_percentage, execution_time.

## Example Usage
```
Task: "Write unit tests for the auth module"
Decomposition:
  1. coverage-analyzer: Assess current coverage
  2. test-writer: Create login tests
  3. test-writer: Create logout tests
  4. fixture-builder: Create mock users
  5. verifier: Run test suite
```
