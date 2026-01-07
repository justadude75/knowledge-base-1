# Implementation Plan

Phased implementation roadmap for the Knowledge System.

---

## Overview

| Phase | Focus | Deliverables |
|-------|-------|--------------|
| **1** | Foundation | SQLite + basic CRUD, directory structure |
| **2** | Vector Storage | LanceDB integration, CodeBERT embeddings |
| **3** | Graph Layer | FalkorDB setup, Cypher queries |
| **4** | Consolidation Layer | Trace deduplication, aggregation, insights |
| **5** | Ingestion Pipeline | GitHub analyzer, pattern detection |
| **6** | Pathfinding Engine | A* implementation, semantic fallback |
| **7** | MCP Server | Tool implementations, server setup |
| **8** | Learning Loop | Execution tracking, metric updates |
| **9** | Dockerization | Container setup, compose orchestration |

---

## Phase 1: Foundation

**Goal:** Establish core storage and basic operations.

### Tasks

- [ ] **1.1** Create directory structure
  ```
  knowledge-base/
  ├── src/
  │   ├── storage/
  │   ├── ingestion/
  │   ├── query_engine/
  │   ├── learning/
  │   └── mcp_server/
  ├── schemas/
  ├── data/
  │   ├── sqlite/
  │   ├── lancedb/
  │   └── repos/
  ├── tests/
  └── scripts/
  ```

- [ ] **1.2** Implement SQLite storage layer
  - File: `src/storage/sqlite.py`
  - Schema initialization
  - Entity CRUD operations
  - FTS index management
  - Tag operations
  - Version/history tracking

- [ ] **1.3** Implement core models
  - File: `src/models/core.py`
  - Pydantic models matching TypeScript schemas
  - Validation logic
  - Serialization helpers

- [ ] **1.4** Basic CLI for testing
  - File: `src/cli.py`
  - Commands: `init`, `add-entity`, `get-entity`, `search`

### Tests
- [ ] SQLite CRUD operations
- [ ] FTS search accuracy
- [ ] Version tracking (append-only)

### Exit Criteria
- Can create, read, update entities via CLI
- FTS search returns relevant results
- History preserved on updates

---

## Phase 2: Vector Storage

**Goal:** Add semantic search capability with code-aware embeddings.

### Tasks

- [ ] **2.1** LanceDB integration
  - File: `src/storage/lancedb.py`
  - Initialize LanceDB tables
  - Add/update embeddings
  - Similarity search

- [ ] **2.2** Embedding service
  - File: `src/embeddings/service.py`
  - CodeBERT model loading
  - Batch embedding generation
  - Caching layer

- [ ] **2.3** Embedding pipeline
  - File: `src/embeddings/pipeline.py`
  - Extract embeddable content from entities
  - Generate and store embeddings
  - Link embeddings to entities

- [ ] **2.4** Semantic search
  - File: `src/query_engine/semantic.py`
  - Query embedding
  - K-NN search
  - Score normalization

### Tests
- [ ] Embedding generation consistency
- [ ] Similarity search accuracy
- [ ] Performance benchmarks (latency, throughput)

### Exit Criteria
- Can embed code and text content
- Semantic search finds relevant matches
- Search latency < 200ms for 10k embeddings

---

## Phase 3: Graph Layer

**Goal:** Enable relationship queries and graph traversal.

### Tasks

- [ ] **3.1** FalkorDB connection
  - File: `src/storage/falkordb.py`
  - Connection management
  - Health checks
  - Query execution

- [ ] **3.2** Graph schema setup
  - Node types: Example, Procedure, Concept, Goal
  - Edge types: all RelationType values
  - Index creation

- [ ] **3.3** Graph operations
  - File: `src/storage/graph_ops.py`
  - Create/update nodes
  - Create/update edges
  - Weight management

- [ ] **3.4** Graph queries
  - File: `src/query_engine/graph.py`
  - Find related entities
  - Path finding (shortest path)
  - Pattern matching

- [ ] **3.5** SQLite-Graph sync
  - Keep SQLite and FalkorDB in sync
  - Handle failures gracefully

### Tests
- [ ] Graph CRUD operations
- [ ] Path finding accuracy
- [ ] Sync consistency

### Exit Criteria
- Can create and traverse relationships
- Shortest path works across node types
- Sync maintains consistency

---

## Phase 4: Consolidation Layer

**Goal:** Prevent database bloat through real-time deduplication and pattern aggregation.

### Tasks

- [ ] **4.1** Trace signature computation
  - File: `src/consolidation/signatures.py`
  - Hash computation from procedure path + error class + context keys
  - Signature comparison utilities
  - Collision handling

- [ ] **4.2** Trace aggregates storage
  - File: `src/consolidation/aggregates.py`
  - SQLite schema for `trace_aggregates` table
  - Aggregate creation and update
  - Occurrence counting
  - Context histogram tracking

- [ ] **4.3** Failure pattern registry
  - File: `src/consolidation/failure_patterns.py`
  - SQLite schema for `failure_patterns` table
  - Pattern detection and classification
  - Resolution linking (failure → fix)
  - Severity assessment

- [ ] **4.4** Knowledge links index
  - File: `src/consolidation/knowledge_links.py`
  - SQLite schema for `knowledge_links` table
  - Concept → Procedure → Trace linking
  - Strength calculation
  - Denormalized query optimization

- [ ] **4.5** Real-time consolidation flow
  - File: `src/consolidation/consolidator.py`
  - Integration with `kb_learn()` endpoint
  - Signature matching on ingest
  - Aggregate update vs creation logic
  - Raw trace buffer management

- [ ] **4.6** Compaction job
  - File: `src/consolidation/compaction.py`
  - Scheduled job (daily)
  - Raw trace archival (7-day retention)
  - Learning consolidation via LLM
  - Stale pattern pruning

- [ ] **4.7** Insight generation
  - File: `src/consolidation/insights.py`
  - Cross-aggregate pattern detection
  - Procedure dependency analysis
  - Context sensitivity detection
  - Resolution pattern extraction

- [ ] **4.8** Graph integration
  - File: `src/consolidation/graph_sync.py`
  - TraceAggregate node creation in FalkorDB
  - RESULT_OF, RESOLVED_BY edge management
  - Aggregate-based Cypher queries

### Tests
- [ ] Signature computation determinism
- [ ] Aggregate merge correctness
- [ ] Resolution linking accuracy
- [ ] Compaction job idempotency
- [ ] Insight pattern validation

### Exit Criteria
- Duplicate traces merge into single aggregate
- Failure patterns track resolution status
- Knowledge links enable concept → trace queries
- Compaction runs without data loss
- Insights surface actionable patterns

---

## Phase 5: Ingestion Pipeline

**Goal:** Automated analysis and ingestion of GitHub repositories.

### Tasks

- [ ] **5.1** GitHub cloner
  - File: `src/ingestion/github.py`
  - Clone repositories (shallow)
  - Rate limiting
  - Cleanup management

- [ ] **5.2** Language analyzer
  - File: `src/ingestion/analyzers/language.py`
  - Language detection
  - Framework detection
  - Dependency extraction

- [ ] **5.3** Architecture analyzer
  - File: `src/ingestion/analyzers/architecture.py`
  - Directory structure analysis
  - Architecture type detection
  - Pattern detection (MVC, microservices, etc.)

- [ ] **5.4** Pattern analyzer
  - File: `src/ingestion/analyzers/patterns.py`
  - Design pattern detection
  - Code smell detection
  - Quality indicators

- [ ] **5.5** Content extractor
  - File: `src/ingestion/extractors/content.py`
  - README parsing
  - Config file extraction
  - Entry point identification

- [ ] **5.6** Ingestion orchestrator
  - File: `src/ingestion/orchestrator.py`
  - Pipeline coordination
  - Error handling
  - Progress reporting

### Tests
- [ ] Clone and analyze sample repos
- [ ] Pattern detection accuracy
- [ ] Architecture classification accuracy

### Exit Criteria
- Can ingest GitHub URLs
- Patterns detected with > 70% accuracy
- Architecture types correctly identified
- Full entity with embeddings created

---

## Phase 6: Pathfinding Engine

**Goal:** Implement core pathfinding from current state to goal.

### Tasks

- [ ] **6.1** Graph-based pathfinding
  - File: `src/query_engine/pathfinder.py`
  - A* algorithm implementation
  - Heuristic: success_rate * (1/distance)
  - Multi-path support

- [ ] **6.2** Semantic pathfinding
  - File: `src/query_engine/semantic_pathfinder.py`
  - Embedding-based bridge finding
  - Fallback when graph path fails

- [ ] **6.3** Path ranking
  - File: `src/query_engine/path_ranker.py`
  - Success probability calculation
  - Effort estimation
  - Path explanation generation

- [ ] **6.4** Unified pathfinder
  - File: `src/query_engine/unified_pathfinder.py`
  - Combine graph + semantic approaches
  - Constraint handling
  - Result formatting

### Tests
- [ ] Known path scenarios
- [ ] Fallback triggering
- [ ] Ranking consistency

### Exit Criteria
- Pathfinding returns valid paths
- Semantic fallback works when no graph path
- Top-ranked paths have > 60% success rate

---

## Phase 7: MCP Server

**Goal:** Expose knowledge base via Model Context Protocol.

### Tasks

- [ ] **7.1** MCP server setup
  - File: `src/mcp_server/server.py`
  - Server initialization
  - Tool registration
  - Resource registration

- [ ] **7.2** Implement kb_search tool
  - File: `src/mcp_server/tools/search.py`
  - Parameter parsing
  - Query execution
  - Result formatting

- [ ] **7.3** Implement kb_pathfind tool
  - File: `src/mcp_server/tools/pathfind.py`
  - State/goal parsing
  - Pathfinder invocation
  - Result formatting

- [ ] **7.4** Implement kb_ingest tool
  - File: `src/mcp_server/tools/ingest.py`
  - Source validation
  - Pipeline triggering
  - Progress/result reporting

- [ ] **7.5** Implement kb_learn tool
  - File: `src/mcp_server/tools/learn.py`
  - Trace recording
  - Metric updates
  - Insight generation

- [ ] **7.6** Implement kb_related tool
  - File: `src/mcp_server/tools/related.py`
  - Graph traversal
  - Result grouping

- [ ] **7.7** Implement kb_explain tool
  - File: `src/mcp_server/tools/explain.py`
  - Entity retrieval
  - Explanation generation
  - Context assembly

- [ ] **7.8** Implement kb_stats tool
  - File: `src/mcp_server/tools/stats.py`
  - Metric aggregation
  - Health checks

- [ ] **7.9** Resource implementations
  - File: `src/mcp_server/resources/`
  - Stats resource
  - Domain summary resource
  - Entity resource

### Tests
- [ ] Tool invocation tests
- [ ] Parameter validation
- [ ] Error handling

### Exit Criteria
- All 7 tools functional
- MCP protocol compliant
- Can be added to Claude settings

---

## Phase 8: Learning Loop

**Goal:** Improve recommendations based on execution feedback.

### Tasks

- [ ] **8.1** Execution tracker
  - File: `src/learning/tracker.py`
  - Trace recording
  - Context capture
  - Duration tracking

- [ ] **8.2** Metric calculator
  - File: `src/learning/metrics.py`
  - EWMA success rate calculation
  - Quality score aggregation
  - Duration statistics

- [ ] **8.3** Path strengthener
  - File: `src/learning/strengthener.py`
  - Update edge weights
  - Strengthen successful paths
  - Weaken failed paths

- [ ] **8.4** Pattern detector
  - File: `src/learning/patterns.py`
  - Analyze execution traces
  - Identify success patterns
  - Generate insights

- [ ] **8.5** Scheduled jobs
  - File: `src/learning/scheduler.py`
  - Periodic pattern detection
  - Stale knowledge cleanup
  - Health monitoring

### Tests
- [ ] Metric calculation accuracy
- [ ] Weight updates propagate
- [ ] Pattern detection triggers

### Exit Criteria
- Success rates update after executions
- Path weights reflect performance
- Insights generated periodically

---

## Phase 9: Dockerization

**Goal:** Containerized deployment ready for production.

### Tasks

- [ ] **9.1** Main Dockerfile
  - File: `Dockerfile`
  - Python base image
  - Dependencies installation
  - Entry point configuration

- [ ] **9.2** Embeddings Dockerfile
  - File: `Dockerfile.embeddings`
  - GPU support
  - Model pre-loading

- [ ] **9.3** Docker Compose
  - File: `docker-compose.yml`
  - Service definitions
  - Volume mounts
  - Network configuration
  - Health checks

- [ ] **9.4** Init scripts
  - File: `scripts/init_db.py`
  - Database initialization
  - Schema creation
  - Initial data loading

- [ ] **9.5** Backup scripts
  - File: `scripts/backup.py`
  - SQLite backup
  - LanceDB export
  - FalkorDB dump

- [ ] **9.6** Documentation
  - Deployment guide
  - Configuration reference
  - Troubleshooting guide

### Tests
- [ ] Container builds successfully
- [ ] Services start and communicate
- [ ] Data persists across restarts

### Exit Criteria
- `docker-compose up` starts full system
- MCP server accessible
- Data survives container restarts

---

## File Index

### Core Files

| File | Phase | Purpose |
|------|-------|---------|
| `src/models/core.py` | 1 | Pydantic models |
| `src/storage/sqlite.py` | 1 | SQLite operations |
| `src/storage/lancedb.py` | 2 | Vector storage |
| `src/storage/falkordb.py` | 3 | Graph storage |
| `src/embeddings/service.py` | 2 | CodeBERT embeddings |
| `src/consolidation/signatures.py` | 4 | Trace signature computation |
| `src/consolidation/aggregates.py` | 4 | Trace aggregation |
| `src/consolidation/consolidator.py` | 4 | Real-time consolidation flow |
| `src/consolidation/insights.py` | 4 | Insight generation |
| `src/ingestion/orchestrator.py` | 5 | Ingestion pipeline |
| `src/query_engine/pathfinder.py` | 6 | A* pathfinding |
| `src/mcp_server/server.py` | 7 | MCP server |
| `src/learning/tracker.py` | 8 | Execution tracking |

### Configuration Files

| File | Purpose |
|------|---------|
| `config/default.yaml` | Default configuration |
| `config/docker.yaml` | Docker-specific config |
| `docker-compose.yml` | Service orchestration |
| `.env.example` | Environment template |

### Test Files

| File | Tests |
|------|-------|
| `tests/test_storage.py` | Storage layer |
| `tests/test_embeddings.py` | Embedding pipeline |
| `tests/test_consolidation.py` | Trace deduplication, aggregation, insights |
| `tests/test_ingestion.py` | Ingestion pipeline |
| `tests/test_pathfinding.py` | Pathfinder |
| `tests/test_mcp.py` | MCP tools |
| `tests/test_learning.py` | Learning loop |

---

## Dependencies

### Python Packages

```
# Core
pydantic>=2.0
sqlalchemy>=2.0
python-dotenv

# Storage
lancedb>=0.3
redis>=4.0  # For FalkorDB
falkordb>=1.0

# Embeddings
transformers>=4.30
torch>=2.0
sentence-transformers>=2.0

# Analysis
gitpython
tree-sitter
pyyaml
requests

# MCP
mcp>=0.1  # Official MCP SDK

# Testing
pytest
pytest-asyncio
pytest-cov

# Dev
black
ruff
mypy
```

### External Services

| Service | Version | Purpose |
|---------|---------|---------|
| FalkorDB | >=1.1 | Graph storage |
| Redis | >=7.0 | FalkorDB backend |

---

## Milestones

| Milestone | Phases | Description |
|-----------|--------|-------------|
| **M1: Storage Complete** | 1-3 | All storage layers functional |
| **M2: Consolidation Complete** | 4 | Trace deduplication and aggregation working |
| **M3: Ingestion Complete** | 5 | Can ingest GitHub repos with pattern detection |
| **M4: Query Complete** | 6 | Pathfinding works with success-rate weighting |
| **M5: MCP Complete** | 7 | All tools implemented including kb_learn integration |
| **M6: Learning Complete** | 8 | Full feedback loop with insight generation |
| **M7: Production Ready** | 9 | Dockerized and documented |

---

## Risk Mitigation

| Risk | Mitigation |
|------|------------|
| FalkorDB performance at scale | Implement query caching, batch operations |
| CodeBERT embedding latency | GPU acceleration, embedding cache |
| Pattern detection accuracy | Start with high-precision patterns, iterate |
| MCP protocol changes | Pin MCP SDK version, abstract interface |
| Data loss | Append-only design, regular backups |

---

## Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Pathfind latency (p95) | < 500ms | Benchmark suite |
| Search latency (p95) | < 200ms | Benchmark suite |
| Pattern detection accuracy | > 70% | Manual validation set |
| Path success rate | > 60% | Execution traces |
| MCP tool reliability | > 99% | Error rate monitoring |
