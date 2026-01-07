# Knowledge Base

An orchestrator-agnostic knowledge system for scalable insights and pathfinding. Designed to serve as a central repository for AI agents to store, query, and learn from examples, procedures, concepts, and execution traces.

## Features

- **Multi-type Knowledge Storage**: Examples, Procedures, Concepts, Goals, and Execution Traces
- **Full-text Search**: FTS5-powered search across all entities
- **Tag System**: Flexible tagging with manual, auto, and inferred tag types
- **Version History**: Append-only versioning with complete history tracking
- **Consolidation Layer**: Trace deduplication, failure pattern tracking, and insight generation
- **Relationship Management**: Graph-like relationships between entities

## Installation

```bash
# Clone the repository
git clone https://github.com/justadude75/knowledge-base-1.git
cd knowledge-base-1

# Install dependencies
pip install -e .

# For development
pip install -e ".[dev]"
```

## Quick Start

```bash
# Initialize the database
python -m src.cli init

# Add an entity
python -m src.cli entity add example \
    --name "FastAPI Project" \
    --domain software-dev \
    --description "A REST API example" \
    --tags "python,fastapi,rest"

# Search for entities
python -m src.cli search "FastAPI"

# View statistics
python -m src.cli stats

# Get entity details
python -m src.cli entity get example:software-dev:fastapi-project --history
```

## Architecture

```
knowledge-base/
├── src/
│   ├── models/          # Pydantic data models
│   │   └── core.py      # Entity types, enums, consolidation models
│   ├── storage/         # Storage layer implementations
│   │   └── sqlite.py    # SQLite + FTS5 storage
│   ├── cli.py           # Command-line interface
│   ├── embeddings/      # (Phase 2) Vector embeddings
│   ├── ingestion/       # (Phase 5) GitHub repo ingestion
│   ├── query_engine/    # (Phase 6) Pathfinding engine
│   ├── consolidation/   # (Phase 4) Trace consolidation
│   ├── learning/        # (Phase 8) Learning loop
│   └── mcp_server/      # (Phase 7) MCP server interface
├── data/
│   ├── sqlite/          # SQLite database files
│   ├── lancedb/         # Vector storage (Phase 2)
│   └── repos/           # Cloned repositories (Phase 5)
├── tests/               # Test suite
├── schemas/             # TypeScript schema definitions
└── config/              # Configuration files
```

## Knowledge Types

### Examples
Concrete implementations, repositories, code snippets, tutorials.

```python
Example(
    id="example:software-dev:fastapi-app",
    name="FastAPI Application",
    domain="software-dev",
    example_type=ExampleType.REPOSITORY,
    tags=[Tag(value="python"), Tag(value="api")],
)
```

### Procedures
Step-by-step processes for accomplishing tasks.

```python
Procedure(
    id="procedure:software-dev:deploy-docker",
    name="Deploy with Docker",
    steps=[
        ProcedureStep(id="1", sequence=1, action="Build", description="Build Docker image"),
        ProcedureStep(id="2", sequence=2, action="Push", description="Push to registry"),
        ProcedureStep(id="3", sequence=3, action="Deploy", description="Deploy to cluster"),
    ],
    success_criteria=["Container running", "Health check passing"],
)
```

### Concepts
Domain knowledge, terminology, patterns.

```python
Concept(
    id="concept:software-dev:microservices",
    name="Microservices Architecture",
    definition="An architectural style that structures an application as a collection of loosely coupled services.",
    concept_type=ConceptType.PATTERN,
)
```

### Goals
Target states for pathfinding.

```python
Goal(
    id="goal:software-dev:high-availability",
    name="Achieve High Availability",
    success_state="System uptime >= 99.9%",
    prerequisites=["Load balancer configured", "Multiple replicas running"],
)
```

### Execution Traces
Records of task executions with outcomes.

```python
ExecutionTrace(
    id="trace:software-dev:deploy-attempt-1",
    goal_description="Deploy new version",
    procedures_used=["procedure:software-dev:deploy-docker"],
    success=True,
    duration_ms=45000,
)
```

## Consolidation Layer

The consolidation layer prevents database bloat by:

- **Trace Aggregation**: Merging similar execution traces into aggregates
- **Failure Pattern Tracking**: Identifying and linking failure patterns to resolutions
- **Knowledge Links**: Creating efficient cross-entity query indexes
- **Insight Generation**: Surfacing actionable patterns from aggregated data

## CLI Commands

| Command | Description |
|---------|-------------|
| `kb init` | Initialize the database |
| `kb stats` | Show database statistics |
| `kb entity add <type>` | Add a new entity |
| `kb entity get <id>` | Get entity by ID |
| `kb entity list` | List entities with filters |
| `kb entity delete <id>` | Delete an entity |
| `kb tag add <id> <tag>` | Add tag to entity |
| `kb tag remove <id> <tag>` | Remove tag from entity |
| `kb tag find <tag>` | Find entities by tag |
| `kb search <query>` | Full-text search |
| `kb export <file>` | Export entities to JSON |
| `kb import <file>` | Import entities from JSON |
| `kb consolidation cleanup` | Clean up expired traces |
| `kb consolidation insights` | List pending insights |

## Implementation Phases

| Phase | Status | Description |
|-------|--------|-------------|
| 1. Foundation | ✅ Complete | SQLite storage, Pydantic models, CLI |
| 2. Vector Storage | 🔲 Planned | LanceDB, CodeBERT embeddings |
| 3. Graph Layer | 🔲 Planned | FalkorDB integration |
| 4. Consolidation | 🔲 Planned | Real-time deduplication, insights |
| 5. Ingestion | 🔲 Planned | GitHub repo analysis |
| 6. Pathfinding | 🔲 Planned | A* algorithm, semantic fallback |
| 7. MCP Server | 🔲 Planned | Model Context Protocol interface |
| 8. Learning Loop | 🔲 Planned | Execution tracking, metrics |
| 9. Dockerization | 🔲 Planned | Container deployment |

## Testing

```bash
# Run all tests
pytest

# Run with coverage
pytest --cov=src

# Run specific test file
pytest tests/test_storage.py -v
```

## License

MIT
