# Knowledge System Architecture

A central, orchestrator-agnostic knowledge system enabling scalable insights and pathfinding through organization. Serves multiple external AI systems via MCP protocol.

---

## Table of Contents

1. [Philosophy](#philosophy)
2. [System Overview](#system-overview)
3. [Knowledge Types](#knowledge-types)
4. [Storage Architecture](#storage-architecture)
5. [Consolidation Layer](#consolidation-layer)
6. [Domain Schemas](#domain-schemas)
7. [Pathfinding Engine](#pathfinding-engine)
8. [Example Contextualization](#example-contextualization)
9. [MCP Interface](#mcp-interface)
10. [Learning Loop](#learning-loop)
11. [Data Flows](#data-flows)
12. [Deployment](#deployment)

---

## Philosophy

> "A central location outside of individual orchestration that enables scalable insights and pathfinding through organization."

### Core Principles

1. **Orchestrator-Agnostic**: Not tied to any specific AI system, Claude session, or orchestrator. Multiple external systems query the same knowledge base.

2. **Pathfinding-First**: Primary use case is "I have X, I want Y - show me what bridges the gap." Knowledge is organized to support goal-directed navigation.

3. **Perpetual Accumulation**: Append-only with timestamps. Knowledge grows, never shrinks. Stale entries marked with `valid_until`, never deleted.

4. **Learning from Execution**: Track what works. Procedures and examples with high success rates get reinforced in pathfinding.

5. **Multi-Modal Knowledge**: Facts, procedures, ontologies, examples, and execution traces - each has its place and schema.

6. **Domain-Specific Schemas**: Different knowledge domains (software-dev, research, data-analysis) have tailored schemas while sharing core primitives.

---

## System Overview

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                              EXTERNAL SYSTEMS                                 │
│   Meta-Orchestrator │ Claude Code │ Other AI Agents │ Custom Applications     │
└──────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                              MCP SERVER LAYER                                 │
│   ┌─────────────┐ ┌─────────────┐ ┌─────────────┐ ┌─────────────┐           │
│   │ kb_search   │ │ kb_pathfind │ │ kb_ingest   │ │ kb_learn    │           │
│   └─────────────┘ └─────────────┘ └─────────────┘ └─────────────┘           │
└──────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                           QUERY ENGINE LAYER                                  │
│   ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐               │
│   │ Semantic Search │ │ Graph Traversal │ │ Pathfinder      │               │
│   │ (Embeddings)    │ │ (Cypher)        │ │ (A* + Heuristics)│              │
│   └─────────────────┘ └─────────────────┘ └─────────────────┘               │
└──────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        KNOWLEDGE REPRESENTATION LAYER                         │
│   ┌────────────────┐ ┌────────────────┐ ┌────────────────┐ ┌──────────────┐ │
│   │ EXAMPLES       │ │ PROCEDURES     │ │ ONTOLOGIES     │ │ TRACES       │ │
│   │ (Repos,        │ │ (How-to,       │ │ (Concepts,     │ │ (Execution   │ │
│   │  Snippets)     │ │  Patterns)     │ │  Relations)    │ │  History)    │ │
│   └────────────────┘ └────────────────┘ └────────────────┘ └──────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                           STORAGE LAYER                                       │
│   ┌────────────────┐ ┌────────────────┐ ┌────────────────┐                   │
│   │ FalkorDB       │ │ LanceDB        │ │ SQLite         │                   │
│   │ (Graph)        │ │ (Vectors)      │ │ (Metadata)     │                   │
│   │ - Relations    │ │ - Code embeds  │ │ - FTS index    │                   │
│   │ - Paths        │ │ - Text embeds  │ │ - Timestamps   │                   │
│   │ - Ontologies   │ │ - Similarity   │ │ - Provenance   │                   │
│   └────────────────┘ └────────────────┘ └────────────────┘                   │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## Knowledge Types

### 1. Examples

Concrete instances: GitHub repos, code snippets, implementation references.

| Attribute | Description |
|-----------|-------------|
| `id` | Unique identifier (e.g., `example:github:owner/repo`) |
| `type` | `repository`, `snippet`, `project`, `tutorial` |
| `source_url` | Origin URL |
| `languages` | Programming languages detected |
| `architecture_type` | Detected: `monolith`, `microservices`, `serverless`, `mvc`, etc. |
| `patterns_detected` | Array of architectural patterns found |
| `dependencies` | Package dependencies extracted |
| `readme_summary` | LLM-generated summary of README |
| `file_tree` | Structural overview of key directories |
| `tags` | Manual/curated tags |
| `embedding_ids` | References to vector embeddings |
| `similar_examples` | Computed similar examples with scores |
| `related_procedures` | Procedures this example demonstrates |

### 2. Procedures

How-to knowledge: step-by-step processes, best practices, patterns.

| Attribute | Description |
|-----------|-------------|
| `id` | Unique identifier (e.g., `proc:auth:jwt-implementation`) |
| `name` | Human-readable name |
| `domain` | Knowledge domain (e.g., `software-dev/auth`) |
| `description` | What this procedure accomplishes |
| `preconditions` | Required state before execution |
| `postconditions` | Expected state after execution |
| `steps` | Ordered array of step objects |
| `variations` | Alternative approaches |
| `success_criteria` | How to verify completion |
| `related_examples` | Examples that demonstrate this procedure |
| `execution_count` | Times this procedure has been used |
| `success_rate` | Computed from execution traces |
| `avg_duration` | Average execution time |

### 3. Ontologies

Conceptual knowledge: domain models, terminology, hierarchies.

| Attribute | Description |
|-----------|-------------|
| `id` | Unique identifier (e.g., `concept:software-dev:design-patterns`) |
| `type` | `concept`, `category`, `term`, `principle` |
| `name` | Display name |
| `domain` | Knowledge domain |
| `definition` | What this concept means |
| `parent` | Parent concept in hierarchy |
| `children` | Child concepts |
| `related` | Related concepts (non-hierarchical) |
| `examples` | Example IDs that illustrate this concept |
| `procedures` | Procedures related to this concept |

### 4. Execution Traces

Learning data: records of what was tried and what worked.

| Attribute | Description |
|-----------|-------------|
| `id` | Unique identifier |
| `timestamp` | When execution occurred |
| `goal` | What was being attempted |
| `approach` | Procedure(s) or examples used |
| `context` | Environmental context |
| `steps_taken` | Actual path through procedures |
| `success` | Boolean outcome |
| `quality_score` | 0-1 quality assessment |
| `learnings` | What was learned (LLM-generated) |
| `failure_reasons` | If failed, why |
| `duration_ms` | How long it took |

---

## Storage Architecture

### FalkorDB (Graph Store)

Redis-based graph database for relationship queries and pathfinding.

**Node Types:**
```cypher
// Examples
(:Example {id, type, architecture_type, success_rate})

// Procedures
(:Procedure {id, name, domain, success_rate, execution_count})

// Concepts
(:Concept {id, name, domain, level})

// Goals
(:Goal {id, description, domain})
```

**Edge Types:**
```cypher
// Example relationships
(e1:Example)-[:SIMILAR_TO {score: 0.87}]->(e2:Example)
(e:Example)-[:DEMONSTRATES]->(p:Procedure)
(e:Example)-[:USES_PATTERN]->(c:Concept)

// Procedure relationships
(p1:Procedure)-[:ENABLES]->(p2:Procedure)  // p1 unlocks p2
(p1:Procedure)-[:ALTERNATIVE_TO]->(p2:Procedure)
(p:Procedure)-[:ACHIEVES]->(g:Goal)
(p:Procedure)-[:REQUIRES_CONCEPT]->(c:Concept)

// Concept relationships
(c1:Concept)-[:IS_A]->(c2:Concept)  // Hierarchy
(c1:Concept)-[:RELATED_TO]->(c2:Concept)

// Goal relationships
(g1:Goal)-[:SUBGOAL_OF]->(g2:Goal)
(g:Goal)-[:REACHED_VIA]->(p:Procedure)
```

### LanceDB (Vector Store)

Embedded vector database for semantic similarity.

**Collections:**
```python
# Code embeddings (CodeBERT/StarCoder)
code_embeddings = {
    "id": str,           # Reference to source
    "source_type": str,  # "example", "snippet", "procedure_step"
    "source_id": str,    # ID in main store
    "content": str,      # Original text (truncated)
    "vector": [float],   # 768-dim CodeBERT embedding
    "language": str,     # Programming language
    "created_at": datetime
}

# Text embeddings (for descriptions, READMEs)
text_embeddings = {
    "id": str,
    "source_type": str,
    "source_id": str,
    "content": str,
    "vector": [float],   # 384-dim MiniLM or 768-dim CodeBERT
    "created_at": datetime
}
```

### SQLite (Metadata Store)

Structured metadata, full-text search, and append-only history.

```sql
-- Core entities (all knowledge types)
CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,  -- 'example', 'procedure', 'concept', 'trace'
    domain TEXT,
    data JSON NOT NULL,  -- Full entity data
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    valid_from DATETIME DEFAULT CURRENT_TIMESTAMP,
    valid_until DATETIME,  -- NULL = current, set = superseded
    version INTEGER DEFAULT 1,
    source TEXT,
    confidence REAL DEFAULT 1.0
);

-- Full-text search index
CREATE VIRTUAL TABLE entities_fts USING fts5(
    id,
    type,
    domain,
    searchable_content,  -- Extracted text for searching
    tokenize='porter'
);

-- Tags (many-to-many)
CREATE TABLE tags (
    entity_id TEXT,
    tag TEXT,
    tag_type TEXT,  -- 'manual', 'auto', 'inferred'
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (entity_id, tag),
    FOREIGN KEY (entity_id) REFERENCES entities(id)
);

-- Execution metrics (append-only)
CREATE TABLE execution_metrics (
    id TEXT PRIMARY KEY,
    entity_id TEXT,  -- procedure or example
    metric_type TEXT,  -- 'execution', 'success', 'duration'
    value REAL,
    context JSON,
    recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entity_id) REFERENCES entities(id)
);

-- Provenance tracking
CREATE TABLE provenance (
    entity_id TEXT,
    source_type TEXT,  -- 'github', 'manual', 'inferred', 'execution'
    source_id TEXT,
    extracted_at DATETIME,
    extractor_version TEXT,
    FOREIGN KEY (entity_id) REFERENCES entities(id)
);

-- Indexes
CREATE INDEX idx_entities_type ON entities(type);
CREATE INDEX idx_entities_domain ON entities(domain);
CREATE INDEX idx_tags_tag ON tags(tag);
CREATE INDEX idx_metrics_entity ON execution_metrics(entity_id);
```

---

## Consolidation Layer

Prevents database bloat by deduplicating traces, aggregating patterns, and linking ontologies to procedures to execution history efficiently.

### Design Principles

1. **Real-Time Deduplication**: On every `kb_learn()` call, check for existing similar patterns before storing
2. **Signature-Based Matching**: Same procedure path + error class + context keys = same pattern
3. **Incremental Learning**: Track deltas and variations, not redundant copies
4. **7-Day Raw Retention**: Keep raw traces for debugging, consolidate after 7 days
5. **Compounding Insights**: Aggregate patterns to surface pluralistic learnings

### Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                          CONSOLIDATION LAYER                                  │
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                               │
│   ┌─────────────────┐      ┌─────────────────┐      ┌─────────────────┐     │
│   │ Trace Ingest    │─────▶│ Signature       │─────▶│ Aggregate       │     │
│   │ (kb_learn)      │      │ Matcher         │      │ Store           │     │
│   └─────────────────┘      └─────────────────┘      └─────────────────┘     │
│           │                        │                        │                │
│           │                        ▼                        ▼                │
│           │                ┌─────────────────┐      ┌─────────────────┐     │
│           │                │ Failure Pattern │      │ Success Pattern │     │
│           │                │ Registry        │      │ Registry        │     │
│           │                └─────────────────┘      └─────────────────┘     │
│           │                        │                        │                │
│           ▼                        └────────────┬───────────┘                │
│   ┌─────────────────┐                          ▼                            │
│   │ Raw Trace       │              ┌─────────────────────┐                  │
│   │ Buffer (7 days) │              │ Resolution Links    │                  │
│   └─────────────────┘              │ (failure → fix)     │                  │
│           │                        └─────────────────────┘                  │
│           ▼                                    │                            │
│   ┌─────────────────┐                          ▼                            │
│   │ Compaction Job  │◀─────────────────────────┘                            │
│   │ (periodic)      │                                                        │
│   └─────────────────┘                                                        │
│                                                                               │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Core Components

#### 1. Trace Signatures

A signature uniquely identifies a class of execution outcomes for deduplication.

```python
def compute_trace_signature(trace: ExecutionTrace) -> str:
    """Generate signature for trace deduplication"""
    components = [
        # Procedure path (ordered)
        "|".join(sorted(trace.procedures_used)),
        # Outcome class
        "success" if trace.success else "failure",
        # Error class (if failure)
        trace.failure_reasons[0].split(":")[0] if trace.failure_reasons else "none",
        # Context dimensions (sorted keys only, not values)
        "|".join(sorted(trace.context.keys())) if trace.context else "no_context",
        # Goal category (first word or normalized)
        trace.goal_description.split()[0].lower() if trace.goal_description else "unknown"
    ]
    return hashlib.sha256("|".join(components).encode()).hexdigest()[:16]
```

#### 2. Trace Aggregates

Instead of storing every trace, aggregate into patterns with counts.

```sql
-- Trace aggregates (consolidated execution patterns)
CREATE TABLE trace_aggregates (
    signature TEXT PRIMARY KEY,
    procedure_path TEXT NOT NULL,       -- JSON array of procedure IDs
    outcome TEXT NOT NULL,              -- 'success' or 'failure'
    error_class TEXT,                   -- Error category if failure
    context_dimensions TEXT,            -- JSON array of context keys
    goal_category TEXT,

    -- Counts
    occurrence_count INTEGER DEFAULT 1,
    success_count INTEGER DEFAULT 0,
    failure_count INTEGER DEFAULT 0,

    -- Temporal
    first_seen DATETIME,
    last_seen DATETIME,

    -- Metrics
    avg_duration_ms REAL,
    avg_quality_score REAL,

    -- Variation tracking
    context_value_histogram JSON,       -- Distribution of context values seen
    error_message_samples JSON,         -- Sample of unique error messages (max 5)

    -- Learnings
    consolidated_learnings TEXT,        -- Merged learnings from all traces

    -- Links
    resolution_signature TEXT,          -- If this failure was resolved, link to success pattern
    related_concepts JSON,              -- Ontology concept IDs involved

    FOREIGN KEY (resolution_signature) REFERENCES trace_aggregates(signature)
);

CREATE INDEX idx_aggregates_outcome ON trace_aggregates(outcome);
CREATE INDEX idx_aggregates_procedure ON trace_aggregates(procedure_path);
CREATE INDEX idx_aggregates_last_seen ON trace_aggregates(last_seen);
```

#### 3. Failure Pattern Registry

Dedicated tracking for failure patterns with resolution links.

```sql
-- Failure patterns with resolution tracking
CREATE TABLE failure_patterns (
    pattern_id TEXT PRIMARY KEY,
    signature TEXT NOT NULL,

    -- Classification
    error_class TEXT NOT NULL,
    error_subclass TEXT,
    affected_procedures JSON,           -- Procedure IDs where this fails
    affected_contexts JSON,             -- Context conditions that trigger this

    -- Statistics
    occurrence_count INTEGER DEFAULT 1,
    last_occurrence DATETIME,

    -- Resolution
    resolved BOOLEAN DEFAULT FALSE,
    resolution_procedure_id TEXT,       -- Procedure that fixes this
    resolution_example_id TEXT,         -- Example that demonstrates fix
    resolution_learnings TEXT,          -- What fixed it
    resolution_timestamp DATETIME,

    -- Severity
    severity TEXT DEFAULT 'medium',     -- 'low', 'medium', 'high', 'critical'
    blocks_goal BOOLEAN DEFAULT FALSE,

    FOREIGN KEY (resolution_procedure_id) REFERENCES entities(id),
    FOREIGN KEY (resolution_example_id) REFERENCES entities(id)
);

CREATE INDEX idx_failures_unresolved ON failure_patterns(resolved, occurrence_count DESC);
CREATE INDEX idx_failures_error_class ON failure_patterns(error_class);
```

#### 4. Ontology-Procedure-Trace Index

Efficient linking structure for cross-entity queries.

```sql
-- Denormalized index linking concepts → procedures → trace aggregates
CREATE TABLE knowledge_links (
    link_id TEXT PRIMARY KEY,

    -- Entity references
    concept_id TEXT,                    -- Ontology concept
    procedure_id TEXT,                  -- Procedure
    example_id TEXT,                    -- Example
    aggregate_signature TEXT,           -- Trace aggregate

    -- Link metadata
    link_type TEXT NOT NULL,            -- 'concept_procedure', 'procedure_trace', 'example_trace', etc.
    strength REAL DEFAULT 1.0,          -- Link weight (from success rates)

    -- Derived metrics
    combined_success_rate REAL,         -- Weighted success across the chain
    execution_count INTEGER,

    -- Temporal
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (concept_id) REFERENCES entities(id),
    FOREIGN KEY (procedure_id) REFERENCES entities(id),
    FOREIGN KEY (example_id) REFERENCES entities(id),
    FOREIGN KEY (aggregate_signature) REFERENCES trace_aggregates(signature)
);

-- Composite indexes for common query patterns
CREATE INDEX idx_links_concept_procedure ON knowledge_links(concept_id, procedure_id);
CREATE INDEX idx_links_procedure_trace ON knowledge_links(procedure_id, aggregate_signature);
CREATE INDEX idx_links_type ON knowledge_links(link_type);
```

### Real-Time Consolidation Flow

```python
def kb_learn_with_consolidation(trace: ExecutionTrace) -> ConsolidationResult:
    """Process new execution trace with real-time consolidation"""

    # 1. Compute signature
    signature = compute_trace_signature(trace)

    # 2. Check for existing aggregate
    existing = get_aggregate(signature)

    if existing:
        # 3a. Update existing aggregate (no new row)
        update_aggregate(existing, trace)
        result = ConsolidationResult(
            action="merged",
            aggregate_id=signature,
            occurrence_count=existing.occurrence_count + 1
        )
    else:
        # 3b. Create new aggregate
        create_aggregate(signature, trace)
        result = ConsolidationResult(
            action="created",
            aggregate_id=signature,
            occurrence_count=1
        )

    # 4. Store raw trace in buffer (7-day retention)
    store_raw_trace(trace, signature, expires_at=now() + timedelta(days=7))

    # 5. Update failure pattern if applicable
    if not trace.success:
        update_failure_pattern(signature, trace)

    # 6. Check for resolution (did this success fix a known failure?)
    if trace.success:
        check_and_link_resolution(signature, trace)

    # 7. Update knowledge links
    update_knowledge_links(trace, signature)

    # 8. Update procedure/example success rates
    update_entity_metrics(trace)

    return result
```

### Compaction Job

Periodic job to archive old raw traces and generate insights.

```python
def run_compaction():
    """Periodic compaction job - runs daily"""

    # 1. Archive raw traces older than 7 days
    expired_traces = get_expired_raw_traces(older_than=timedelta(days=7))
    for trace in expired_traces:
        archive_trace(trace)  # Move to archive table or delete

    # 2. Consolidate learnings in aggregates
    for aggregate in get_aggregates_needing_consolidation():
        raw_learnings = get_raw_learnings(aggregate.signature)
        consolidated = llm_summarize_learnings(raw_learnings)
        update_aggregate_learnings(aggregate.signature, consolidated)

    # 3. Detect cross-aggregate patterns
    patterns = detect_meta_patterns()
    for pattern in patterns:
        # "Procedure X fails 80% when preceded by Y"
        # "Context key 'framework=react' correlates with success"
        store_insight(pattern)

    # 4. Prune stale failure patterns (resolved > 30 days ago)
    prune_resolved_patterns(resolved_before=timedelta(days=30))

    # 5. Refresh knowledge link strengths
    refresh_link_strengths()
```

### Insight Generation

Automatically surface compounding insights from aggregated data.

```python
def generate_insights() -> List[Insight]:
    """Generate actionable insights from consolidated data"""
    insights = []

    # Pattern 1: Procedure success depends on predecessor
    for proc_id in get_all_procedures():
        predecessors = analyze_successful_predecessors(proc_id)
        if predecessors.correlation > 0.7:
            insights.append(Insight(
                type="procedure_dependency",
                message=f"'{proc_id}' succeeds {predecessors.rate:.0%} more when preceded by '{predecessors.best}'",
                confidence=predecessors.correlation,
                actionable=True,
                suggested_action=f"Add '{predecessors.best}' as prerequisite for '{proc_id}'"
            ))

    # Pattern 2: Context conditions predict failure
    for failure in get_frequent_failures(min_count=5):
        context_analysis = analyze_failure_contexts(failure)
        if context_analysis.dominant_context:
            insights.append(Insight(
                type="context_sensitivity",
                message=f"'{failure.error_class}' occurs {context_analysis.rate:.0%} of time when {context_analysis.dominant_context}",
                confidence=context_analysis.confidence,
                actionable=True,
                suggested_action=f"Add warning for context: {context_analysis.dominant_context}"
            ))

    # Pattern 3: Resolution patterns (what fixes what)
    for resolution in get_successful_resolutions():
        insights.append(Insight(
            type="resolution_pattern",
            message=f"'{resolution.fix_procedure}' resolves '{resolution.failure_class}' in {resolution.success_rate:.0%} of cases",
            confidence=resolution.sample_size / 10,  # More samples = more confident
            actionable=True,
            suggested_action=f"Link '{resolution.fix_procedure}' as resolution for '{resolution.failure_class}'"
        ))

    return insights
```

### Graph Integration

The consolidation layer integrates with FalkorDB for efficient querying.

```cypher
// New node type for aggregated patterns
(:TraceAggregate {signature, outcome, occurrence_count, success_rate})

// Edges linking to procedures and concepts
(ta:TraceAggregate)-[:RESULT_OF]->(p:Procedure)
(ta:TraceAggregate)-[:INVOLVES_CONCEPT]->(c:Concept)
(ta:TraceAggregate)-[:RESOLVED_BY]->(p2:Procedure)

// Query: Find procedures with high failure rates in specific contexts
MATCH (p:Procedure)<-[:RESULT_OF]-(ta:TraceAggregate {outcome: 'failure'})
WHERE ta.occurrence_count > 5
RETURN p.name, ta.error_class, ta.occurrence_count, ta.context_dimensions
ORDER BY ta.occurrence_count DESC

// Query: Find resolution chains
MATCH (fail:TraceAggregate {outcome: 'failure'})-[:RESOLVED_BY]->(fix:Procedure)
RETURN fail.error_class, fix.name, fail.occurrence_count
ORDER BY fail.occurrence_count DESC
```

### Configuration

```yaml
consolidation:
  # Signature matching
  signature_components:
    - procedure_path
    - outcome
    - error_class
    - context_keys
    - goal_category

  # Retention
  raw_trace_retention_days: 7
  resolved_pattern_retention_days: 30

  # Compaction
  compaction_schedule: "0 2 * * *"  # 2 AM daily
  min_traces_for_insight: 5

  # Thresholds
  correlation_threshold: 0.7
  high_frequency_failure_threshold: 10

  # Limits
  max_error_samples_per_aggregate: 5
  max_context_histogram_buckets: 20
```

---

## Domain Schemas

Each knowledge domain extends core schemas with domain-specific attributes.

### software-dev Domain

```typescript
interface SoftwareDevExample extends Example {
  languages: string[];
  framework: string;
  architecture_type: 'monolith' | 'microservices' | 'serverless' | 'mvc' | 'layered' | 'event-driven';
  patterns_detected: ArchitecturePattern[];
  dependencies: Dependency[];
  build_system: string;
  test_framework: string;
}

interface ArchitecturePattern {
  name: string;  // 'factory', 'repository', 'service-layer', etc.
  confidence: number;
  locations: string[];  // File paths where detected
}

interface SoftwareDevProcedure extends Procedure {
  language_specific: boolean;
  languages: string[];
  frameworks: string[];
  complexity: 'beginner' | 'intermediate' | 'advanced';
  estimated_loc: number;  // Lines of code
}
```

### research Domain

```typescript
interface ResearchExample extends Example {
  paper_url?: string;
  authors?: string[];
  publication_date?: string;
  abstract_summary: string;
  methodology: string;
  findings: string[];
  limitations: string[];
}

interface ResearchProcedure extends Procedure {
  research_type: 'literature_review' | 'experiment' | 'analysis' | 'synthesis';
  required_tools: string[];
  data_requirements: string[];
}
```

### data-analysis Domain

```typescript
interface DataAnalysisExample extends Example {
  dataset_types: string[];
  techniques: string[];
  visualization_types: string[];
  tools: string[];
  data_size_category: 'small' | 'medium' | 'large' | 'big-data';
}

interface DataAnalysisProcedure extends Procedure {
  input_data_format: string[];
  output_format: string[];
  statistical_methods: string[];
}
```

---

## Pathfinding Engine

The core capability: given current state and goal, find the best path.

### Algorithm

```
Input: current_state, goal_state, constraints
Output: Ordered list of (procedure, example) pairs with confidence scores

1. MATCH current_state to existing concepts/examples in graph
2. MATCH goal_state to target concepts/goals in graph
3. FIND candidate paths using A* with heuristics:
   - Distance: Graph edge weights (lower = stronger connection)
   - Cost: 1 / success_rate (prefer high success procedures)
   - Heuristic: Embedding similarity(current_node, goal)
4. RANK paths by:
   - Total success probability (product of procedure success rates)
   - Path length (shorter = better, with diminishing returns)
   - Example availability (paths with examples > paths without)
5. RETURN top K paths with:
   - Procedure sequence
   - Related examples for each step
   - Confidence score
   - Estimated effort
```

### Cypher Query Examples

```cypher
// Find paths from current architecture to target
MATCH path = (start:Concept {name: 'monolith'})-[:ENABLES|TRANSFORMS*1..5]->(end:Concept {name: 'microservices'})
WHERE all(node in nodes(path) WHERE node.success_rate > 0.6)
RETURN path, reduce(score = 1.0, n in nodes(path) | score * n.success_rate) as confidence
ORDER BY confidence DESC, length(path)
LIMIT 5

// Find procedures that achieve a goal
MATCH (p:Procedure)-[:ACHIEVES]->(g:Goal {id: 'implement-auth'})
OPTIONAL MATCH (p)-[:DEMONSTRATED_BY]->(e:Example)
RETURN p, collect(e) as examples, p.success_rate
ORDER BY p.success_rate DESC

// Find similar examples to learn from
MATCH (e:Example {id: 'example:github:my/current-project'})
MATCH (e)-[:SIMILAR_TO]->(similar:Example)
WHERE similar.success_rate > 0.7
RETURN similar, similar.tags, similar.patterns_detected
ORDER BY similar.success_rate DESC
LIMIT 10
```

### Semantic Pathfinding

When graph paths are insufficient, use embeddings:

```python
def semantic_pathfind(current_embedding, goal_embedding, k=5):
    """Find examples/procedures that semantically bridge current → goal"""

    # Find midpoint in embedding space
    midpoint = (current_embedding + goal_embedding) / 2

    # Search for entities near the midpoint (bridges)
    bridges = vector_store.search(midpoint, k=k*2)

    # Filter to those that have graph connections
    valid_bridges = [b for b in bridges if graph.has_path(current_id, b.id)]

    # Rank by combined graph distance + embedding distance
    ranked = sorted(valid_bridges, key=lambda b:
        graph_distance(current_id, b.id) + embedding_distance(b.vector, goal_embedding)
    )

    return ranked[:k]
```

---

## Example Contextualization

How examples are ingested, analyzed, and stored.

### Ingestion Pipeline

```
GitHub URL → Clone → Analyze → Extract → Embed → Store → Relate

1. CLONE
   - git clone --depth=1 (shallow for large repos)
   - Store in temp directory

2. ANALYZE
   - Language detection (linguist or custom)
   - Dependency extraction (package.json, requirements.txt, etc.)
   - Architecture detection (directory structure patterns)
   - README parsing and summarization

3. EXTRACT
   - File tree (key directories only)
   - Pattern detection (design patterns in code)
   - API surface (exported functions/classes)
   - Configuration analysis

4. EMBED
   - README/docs → text embeddings
   - Key code files → CodeBERT embeddings
   - Store in LanceDB with metadata

5. STORE
   - Create Example entity in SQLite
   - Add to FalkorDB graph with detected patterns
   - Create provenance record

6. RELATE
   - Find similar examples via embedding similarity
   - Link to relevant concepts in ontology
   - Associate with applicable procedures
```

### Pattern Detection

Architecture patterns detected from structure and code:

| Pattern | Detection Method |
|---------|------------------|
| MVC | Presence of `models/`, `views/`, `controllers/` or equivalents |
| Microservices | Multiple service directories, docker-compose with services |
| Serverless | Lambda handlers, serverless.yml, function-based structure |
| Layered | Clear separation: `domain/`, `application/`, `infrastructure/` |
| Event-Driven | Message queues, event emitters, pub/sub patterns |
| Repository Pattern | Repository classes, data access abstraction |
| Factory Pattern | Factory classes/functions, object creation abstraction |
| Service Layer | Service classes, business logic separation |

---

## MCP Interface

Model Context Protocol server exposing knowledge base to AI systems.

### Tools

```typescript
// Search across all knowledge types
interface kb_search {
  query: string;           // Natural language query
  types?: KnowledgeType[]; // Filter by type
  domain?: string;         // Filter by domain
  limit?: number;          // Max results
  mode?: 'semantic' | 'keyword' | 'hybrid';
}

// Pathfinding from current state to goal
interface kb_pathfind {
  current_state: string;   // Description of current state
  goal: string;            // Description of desired goal
  constraints?: {
    max_steps?: number;
    required_patterns?: string[];
    excluded_patterns?: string[];
    min_success_rate?: number;
  };
}

// Ingest new knowledge
interface kb_ingest {
  type: 'example' | 'procedure' | 'concept';
  source_url?: string;     // For examples: GitHub URL
  data?: object;           // For procedures/concepts: structured data
  tags?: string[];
  domain: string;
}

// Record execution outcome (learning)
interface kb_learn {
  procedure_id?: string;   // Procedure used
  example_id?: string;     // Example followed
  goal: string;            // What was attempted
  success: boolean;        // Did it work?
  quality_score?: number;  // 0-1 quality
  learnings?: string;      // What was learned
  context?: object;        // Environmental context
}

// Get related knowledge
interface kb_related {
  entity_id: string;       // ID of any entity
  relation_types?: string[];  // Filter by relation type
  depth?: number;          // How many hops
}

// Explain a concept or procedure
interface kb_explain {
  entity_id: string;       // What to explain
  depth?: 'summary' | 'detailed' | 'comprehensive';
  include_examples?: boolean;
}
```

### Resources

```typescript
// Expose knowledge base state
resources: {
  "kb://stats": {
    // Knowledge base statistics
    total_examples: number;
    total_procedures: number;
    total_concepts: number;
    domains: string[];
    last_updated: datetime;
  },

  "kb://domain/{domain}": {
    // Domain-specific summary
    examples_count: number;
    procedures_count: number;
    concepts_count: number;
    top_patterns: string[];
    success_rate_avg: number;
  }
}
```

---

## Learning Loop

How the system improves from execution feedback.

```
┌─────────────────────────────────────────────────────────────────┐
│                      LEARNING LOOP                               │
└─────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────┐
│  1. RECORD EXECUTION                                             │
│     - kb_learn() called after task completion                   │
│     - Store execution trace with context                        │
│     - Link to procedures/examples used                          │
└─────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────┐
│  2. UPDATE METRICS                                               │
│     - Recalculate success_rate for procedures                   │
│     - Adjust edge weights in graph (successful paths stronger)  │
│     - Update confidence scores                                   │
└─────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────┐
│  3. PATTERN DETECTION (periodic)                                 │
│     - Analyze recent executions for patterns                    │
│     - Identify: which procedures work in which contexts         │
│     - Identify: which examples led to success                   │
│     - Identify: which paths are dead ends                       │
└─────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────┐
│  4. STRENGTHEN/WEAKEN PATHS                                      │
│     - Increase edge weights for successful paths                │
│     - Decrease weights for failed paths                         │
│     - Create new edges when patterns show hidden connections    │
└─────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────┐
│  5. GENERATE INSIGHTS                                            │
│     - "Procedure X has 90% success when preceded by Y"          │
│     - "Examples with pattern A are 2x more reusable"            │
│     - "Domain D lacks procedures for goal G"                    │
└─────────────────────────────────────────────────────────────────┘
```

### Success Rate Calculation

```python
def update_success_rate(entity_id: str):
    """Update success rate using exponentially weighted moving average"""

    # Recent executions weighted more heavily
    traces = get_execution_traces(entity_id, limit=100)

    if not traces:
        return None

    # EWMA with decay factor
    decay = 0.95
    weighted_sum = 0
    weight_total = 0

    for i, trace in enumerate(traces):
        weight = decay ** i
        weighted_sum += weight * (1 if trace.success else 0)
        weight_total += weight

    success_rate = weighted_sum / weight_total

    # Update entity
    update_entity(entity_id, {'success_rate': success_rate})

    # Update graph edges
    update_graph_weights(entity_id, success_rate)
```

---

## Data Flows

### Query Flow

```
User Query → MCP Server
                │
                ▼
        ┌───────────────────┐
        │ Parse Query Intent │
        │ - Search?          │
        │ - Pathfind?        │
        │ - Explain?         │
        └───────────────────┘
                │
        ┌───────┴───────┐
        ▼               ▼
   [Search]        [Pathfind]
        │               │
        ▼               ▼
   ┌─────────┐   ┌─────────────┐
   │ LanceDB │   │ FalkorDB    │
   │ Vector  │   │ Graph       │
   │ Search  │   │ Traversal   │
   └─────────┘   └─────────────┘
        │               │
        └───────┬───────┘
                ▼
        ┌───────────────────┐
        │ SQLite Metadata   │
        │ Enrichment        │
        └───────────────────┘
                │
                ▼
        ┌───────────────────┐
        │ Rank & Format     │
        │ Results           │
        └───────────────────┘
                │
                ▼
          Response to User
```

### Ingestion Flow

```
Source (GitHub URL / Manual Input)
                │
                ▼
        ┌───────────────────┐
        │ Validate & Parse  │
        └───────────────────┘
                │
                ▼
        ┌───────────────────┐
        │ Clone/Extract     │
        │ (if GitHub)       │
        └───────────────────┘
                │
                ▼
        ┌───────────────────┐
        │ Analyze Content   │
        │ - Languages       │
        │ - Patterns        │
        │ - Architecture    │
        └───────────────────┘
                │
                ▼
        ┌───────────────────┐
        │ Generate          │
        │ Embeddings        │
        │ (CodeBERT)        │
        └───────────────────┘
                │
        ┌───────┴───────────┬───────────────┐
        ▼                   ▼               ▼
   ┌─────────┐       ┌─────────┐     ┌─────────┐
   │ SQLite  │       │ LanceDB │     │ FalkorDB│
   │ Entity  │       │ Vectors │     │ Graph   │
   │ + Meta  │       │         │     │ Nodes   │
   └─────────┘       └─────────┘     └─────────┘
                │
                ▼
        ┌───────────────────┐
        │ Find & Create     │
        │ Relationships     │
        └───────────────────┘
                │
                ▼
        ┌───────────────────┐
        │ Update Indexes    │
        │ FTS, Graph edges  │
        └───────────────────┘
```

---

## Deployment

Docker-based deployment with all services.

### docker-compose.yml

```yaml
version: '3.8'

services:
  knowledge-base:
    build: .
    ports:
      - "3100:3100"  # MCP server port
    volumes:
      - ./data/sqlite:/app/data/sqlite
      - ./data/lancedb:/app/data/lancedb
      - ./data/repos:/app/data/repos  # Cloned repos cache
    environment:
      - FALKORDB_HOST=falkordb
      - FALKORDB_PORT=6379
      - EMBEDDINGS_MODEL=microsoft/codebert-base
    depends_on:
      - falkordb

  falkordb:
    image: falkordb/falkordb:latest
    ports:
      - "6379:6379"
    volumes:
      - ./data/falkordb:/data
    command: --appendonly yes

  # Optional: embedding service for GPU acceleration
  embeddings:
    build:
      context: .
      dockerfile: Dockerfile.embeddings
    ports:
      - "8080:8080"
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

### Directory Structure

```
knowledge-base/
├── docker-compose.yml
├── Dockerfile
├── Dockerfile.embeddings
├── ARCHITECTURE.md          # This document
├── src/
│   ├── mcp_server.py        # MCP protocol implementation
│   ├── query_engine.py      # Search and pathfinding
│   ├── ingestion/
│   │   ├── github.py        # GitHub repo ingestion
│   │   ├── analyzer.py      # Pattern detection
│   │   └── embeddings.py    # Embedding generation
│   ├── storage/
│   │   ├── sqlite.py        # SQLite operations
│   │   ├── lancedb.py       # Vector operations
│   │   └── falkordb.py      # Graph operations
│   ├── learning/
│   │   ├── tracker.py       # Execution tracking
│   │   └── optimizer.py     # Success rate updates
│   └── schemas/
│       ├── core.py          # Core type definitions
│       ├── software_dev.py  # Domain schema
│       ├── research.py
│       └── data_analysis.py
├── data/
│   ├── sqlite/
│   ├── lancedb/
│   ├── falkordb/
│   └── repos/
├── tests/
└── scripts/
    ├── init_db.py
    ├── import_examples.py
    └── benchmark.py
```

---

## Key Metrics

System health and performance tracking.

| Metric | Description | Target |
|--------|-------------|--------|
| `pathfind_latency_p95` | 95th percentile pathfinding time | < 500ms |
| `search_latency_p95` | 95th percentile search time | < 200ms |
| `ingestion_rate` | Examples ingested per hour | > 10/hour |
| `path_success_rate` | % of recommended paths that succeed | > 70% |
| `knowledge_coverage` | % of domains with > 10 examples | > 80% |
| `embedding_freshness` | Age of oldest un-embedded content | < 24h |

---

## References

**Sources consulted during architecture design:**

- [Graphiti](https://github.com/getzep/graphiti) - Temporally-aware knowledge graphs
- [Cognee + LanceDB](https://lancedb.com/blog/case-study-cognee/) - Graph + Vector hybrid memory
- [LanceDB](https://github.com/lancedb/lancedb) - Embedded vector database
- [FalkorDB](https://github.com/FalkorDB/FalkorDB) - Redis-based graph database
- [semantic-code-search](https://github.com/sturdy-dev/semantic-code-search) - Local code search
- [Agent Memory Research](https://github.com/Shichun-Liu/Agent-Memory-Paper-List) - Memory systems survey
- [txtai](https://github.com/neuml/txtai) - All-in-one embeddings framework
