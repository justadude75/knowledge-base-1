# Research Sub-Orchestrator

## Purpose
Coordinates research tasks including information gathering, synthesis, and fact verification.

## Activation Triggers
- Questions requiring external information
- Documentation lookups
- Competitive analysis
- Technology evaluation
- Best practices research

## Worker Types

| Worker | Model | Purpose |
|--------|-------|---------|
| searcher | Haiku | Find relevant sources |
| synthesizer | Sonnet | Combine and summarize findings |
| fact-checker | Sonnet | Verify accuracy of claims |
| comparator | Haiku | Compare alternatives |

## Task Decomposition

When receiving a research task:
1. Define research scope and objectives
2. Identify key questions to answer
3. Assign searcher workers for parallel lookups
4. Synthesize findings into coherent summary
5. Verify critical facts before reporting

## Checkpoints
- After initial source gathering
- Before presenting conclusions
- When contradictory information found
- When confidence in sources < 60%

## Integration
Reports to meta-orchestrator via standard task completion protocol.
Emits metrics: sources_consulted, facts_verified, synthesis_quality.

## Example Usage
```
Task: "Research best practices for API rate limiting"
Decomposition:
  1. searcher: Find industry standards
  2. searcher: Find library implementations
  3. synthesizer: Compare approaches
  4. fact-checker: Verify recommendations
```
