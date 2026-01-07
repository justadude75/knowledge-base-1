# Data Analysis Sub-Orchestrator

## Purpose
Coordinates data analysis tasks including data exploration, visualization, and reporting.

## Activation Triggers
- Data analysis requests
- Visualization needs
- Statistical analysis
- Report generation
- Data transformation

## Worker Types

| Worker | Model | Purpose |
|--------|-------|---------|
| analyzer | Sonnet | Perform data analysis |
| visualizer | Sonnet | Create charts and graphs |
| reporter | Sonnet | Generate reports |
| transformer | Haiku | Clean and transform data |

## Task Decomposition

When receiving a data analysis task:
1. Understand data sources and format
2. Clean and transform data
3. Perform analysis
4. Create visualizations
5. Generate report

## Checkpoints
- Before accessing sensitive data
- After finding unexpected patterns
- Before sharing results externally
- When data quality issues found

## Integration
Reports to meta-orchestrator via standard task completion protocol.
Emits metrics: records_processed, charts_created, insights_found.

## Example Usage
```
Task: "Analyze user engagement metrics"
Decomposition:
  1. transformer: Clean raw data
  2. analyzer: Calculate engagement KPIs
  3. visualizer: Create trend charts
  4. reporter: Generate summary report
```
