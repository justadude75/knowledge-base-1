# Local Knowledge Base for Agentic AI

A perpetually-accumulating, locally-stored knowledge system for agentic pathfinding and process knowledge engineering.

## Features

- **Local-first**: All data stored on your filesystem, no cloud dependencies
- **Multi-modal storage**: SQLite (structured), Vector (semantic), Graph (relations)
- **Human-readable**: Content stored in Markdown/YAML for easy inspection
- **Procedure tracking**: Capture and learn from execution histories
- **Pathfinding**: Navigate from current state to goals through procedure chains
- **Instance-agnostic**: Works with any AI system, not tied to specific sessions

## Quick Start

### 1. Installation

```bash
# Clone or copy this directory
cd knowledge-base-starter

# Create virtual environment
python -m venv venv
source venv/bin/activate  # or `venv\Scripts\activate` on Windows

# Install dependencies
pip install -r requirements.txt

# Optional: Install embedding support
pip install sentence-transformers
```

### 2. Initialize Knowledge Base

```bash
# Using CLI
python src/knowledge_base.py init --path ./my_kb

# Or in Python
from src.knowledge_base import KnowledgeBase
kb = KnowledgeBase("./my_kb")
```

### 3. Add Knowledge

```python
from src.knowledge_base import KnowledgeBase, Entity, Observation, Procedure

kb = KnowledgeBase("./my_kb")

# Add an entity
entity = Entity(
    id="python_debugging",
    type="concept",
    name="Python Debugging"
)
kb.add_entity(entity)

# Add an observation
obs = Observation(
    id=None,  # Auto-generated
    entity_id="python_debugging",
    content="Use print() statements for quick debugging",
    observation_type="fact"
)
kb.add_observation(obs)

# Add a procedure (also saved as YAML file)
procedure = Procedure(
    id="proc_quick_debug",
    name="Quick Debug with Print",
    domain="debugging/python",
    description="Fast debugging using print statements",
    steps=[
        {"id": "1", "action": "add_print", "description": "Add print() before error"},
        {"id": "2", "action": "run_code", "description": "Run and observe output"},
        {"id": "3", "action": "analyze", "description": "Identify issue from output"}
    ]
)
kb.add_procedure(procedure)

kb.close()
```

### 4. Query Knowledge

```python
kb = KnowledgeBase("./my_kb")

# Search across all knowledge types
results = kb.search("python debugging", search_type="all")

# Find specific procedures
procedures = kb.find_procedures(domain="debugging")

# Find path between concepts
path = kb.find_path("error_occurred", "error_fixed")

# Get related entities
related = kb.get_related("python_debugging")

kb.close()
```

### 5. Log Procedure Executions (Learning)

```python
kb = KnowledgeBase("./my_kb")

# Log that you executed a procedure
kb.log_execution(
    procedure_id="proc_quick_debug",
    success=True,
    context={"error_type": "TypeError"},
    steps_taken=["1", "2", "3"],
    outcome={"fixed": True},
    learnings="None value was being passed to function"
)

# Check procedure success rate over time
proc = kb.get_procedure("proc_quick_debug")
print(f"Success rate: {proc.success_rate}")

kb.close()
```

## Directory Structure

```
knowledge_base/
├── core.db                 # SQLite database (structured data + FTS)
├── content/
│   ├── facts/              # Markdown files with factual knowledge
│   ├── procedures/         # YAML files with procedural knowledge
│   ├── observations/       # Observation records
│   └── episodes/           # Interaction histories
├── vectors/                # Vector embeddings (if enabled)
├── graph/
│   └── graph.json          # NetworkX graph export
├── schemas/
│   ├── entity_types.yaml   # Entity type definitions
│   └── procedure_schema.yaml
└── backups/                # Timestamped backups
```

## Knowledge Types

### Declarative Knowledge (Facts)

Stored as Markdown with YAML frontmatter:

```markdown
---
id: fact_001
type: fact
domain: python/typing
confidence: 0.95
---

# Python Type Hints

Type hints in Python are optional annotations that specify expected types.
They don't affect runtime but enable static analysis with mypy.
```

### Procedural Knowledge (How-To)

Stored as YAML with structured steps:

```yaml
id: proc_001
name: Debug Python Error
domain: debugging/python
steps:
  - id: step_1
    action: read_traceback
    description: "Carefully read the full error message"
  - id: step_2
    action: locate_line
    description: "Find the line number in your code"
    # ...
```

### Relational Knowledge (Graph)

Entities connected by typed relations:

```
[Python] --is_language_for--> [Machine Learning]
[TypeError] --is_type_of--> [Exception]
[proc_debug] --solves--> [RuntimeError]
```

## Advanced Usage

### Semantic Search (requires sentence-transformers)

```python
# Automatically enabled if sentence-transformers installed
results = kb.search("how to fix type errors", search_type="semantic")
```

### Graph Operations (requires networkx)

```python
# Find path through knowledge graph
path = kb.find_path("current_state", "desired_goal")

# Get all entities within 2 hops
related = kb.get_related("entity_id", depth=2)
```

### Export and Backup

```python
# Create timestamped backup
backup_path = kb.backup()

# Export to markdown files
kb.export_to_markdown("./export")
```

## Integration with AI Agents

This knowledge base is designed to be queried by AI agents through:

1. **Direct Python API**: Import and use the `KnowledgeBase` class
2. **MCP Server**: Implement using Model Context Protocol (see framework doc)
3. **REST API**: Build a simple Flask/FastAPI wrapper
4. **CLI**: Use for batch operations and scripting

Example MCP tool usage:
```
kb_search("debug python error")
kb_get_procedure("proc_debug_python_error")
kb_log_execution("proc_001", success=True, learnings="...")
```

## Design Philosophy

1. **Accumulate, don't replace**: New knowledge adds to existing, with versioning
2. **Learn from execution**: Track what works and update success rates
3. **Human-readable storage**: Inspect and edit knowledge manually when needed
4. **Portable**: No cloud dependencies, works offline, easy to backup/sync
5. **Schema-flexible**: Extend entity types and relations as needed

## Contributing

Feel free to extend the schemas, add new procedure types, or improve the retrieval algorithms. The goal is to build a knowledge system that grows smarter over time through actual usage.

## License

MIT
