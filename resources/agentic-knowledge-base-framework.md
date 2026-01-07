# Operationalizing a Local Knowledge Base for Agentic Pathfinding & Process Knowledge Engineering

## Executive Summary

This document outlines a framework for building a perpetually-accumulating, locally-stored knowledge base optimized for agentic AI systems. The architecture is designed to be instance-agnostic (not tied to specific Claude sessions or observability outputs) while supporting:

- **Pathfinding**: Navigation through decision spaces, task sequences, and goal hierarchies
- **Process Knowledge Engineering**: Capturing, structuring, and querying procedural knowledge
- **Fact Analysis**: Declarative knowledge storage with relationship modeling
- **World/Master Pathing**: Building comprehensive mental maps of how to accomplish goals across domains

---

## Part 1: Architectural Foundation

### 1.1 The Three-Layer Knowledge Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    RETRIEVAL & QUERY LAYER                       │
│  (Semantic Search, Graph Traversal, Procedural Lookup)          │
├─────────────────────────────────────────────────────────────────┤
│                    KNOWLEDGE REPRESENTATION LAYER                │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │
│  │ DECLARATIVE  │  │ PROCEDURAL   │  │ RELATIONAL   │          │
│  │ (Facts)      │  │ (How-To)     │  │ (Graphs)     │          │
│  └──────────────┘  └──────────────┘  └──────────────┘          │
├─────────────────────────────────────────────────────────────────┤
│                    STORAGE LAYER                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │
│  │ SQLite       │  │ Vector Store │  │ Graph Store  │          │
│  │ (Structured) │  │ (Embeddings) │  │ (Relations)  │          │
│  └──────────────┘  └──────────────┘  └──────────────┘          │
└─────────────────────────────────────────────────────────────────┘
```

### 1.2 Core Design Principles

1. **Local-First**: All data stored on local filesystem; no cloud dependencies
2. **Format Agnostic Inputs**: Accept markdown, YAML, JSON, plain text
3. **Human-Readable Storage**: Prefer formats that can be inspected/edited manually
4. **Incremental Accumulation**: Support continuous addition without full recomputation
5. **Multi-Modal Retrieval**: Support semantic, keyword, graph, and procedural queries
6. **Temporal Awareness**: Track when knowledge was added and how it evolves

---

## Part 2: Storage Layer Implementation

### 2.1 Primary Storage: SQLite + Extensions

SQLite serves as the backbone for structured metadata, indexes, and full-text search.

```
knowledge_base/
├── core.db                 # Main SQLite database
├── vectors/                # Vector embeddings (FAISS/ChromaDB)
│   ├── index.faiss
│   └── metadata.json
├── graph/                  # Knowledge graph (JSON-LD or JSONL)
│   └── entities.jsonl
├── content/                # Raw content files
│   ├── facts/              # Declarative knowledge
│   ├── procedures/         # Procedural knowledge
│   ├── observations/       # Runtime learnings
│   └── episodes/           # Interaction histories
└── schemas/                # Ontology definitions
    ├── entities.yaml
    └── procedures.yaml
```

**SQLite Schema for Core Metadata:**

```sql
-- Core entity registry
CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    source TEXT,                    -- Origin of this knowledge
    confidence REAL DEFAULT 1.0,    -- Epistemic confidence
    metadata JSON
);

-- Observations (atomic facts about entities)
CREATE TABLE observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT REFERENCES entities(id),
    content TEXT NOT NULL,
    observation_type TEXT,          -- fact, inference, hypothesis
    valid_from DATETIME,
    valid_until DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    source TEXT,
    embedding_id TEXT               -- Reference to vector store
);

-- Relations between entities
CREATE TABLE relations (
    id TEXT PRIMARY KEY,
    from_entity TEXT REFERENCES entities(id),
    to_entity TEXT REFERENCES entities(id),
    relation_type TEXT NOT NULL,
    weight REAL DEFAULT 1.0,
    metadata JSON,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Procedures (how-to knowledge)
CREATE TABLE procedures (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    domain TEXT,                    -- e.g., "coding", "research", "analysis"
    description TEXT,
    preconditions JSON,             -- Required state before execution
    postconditions JSON,            -- Expected state after execution
    steps JSON,                     -- Ordered list of steps
    variations JSON,                -- Alternative approaches
    success_criteria JSON,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    execution_count INTEGER DEFAULT 0,
    success_rate REAL
);

-- Execution traces (learning from procedure runs)
CREATE TABLE execution_traces (
    id TEXT PRIMARY KEY,
    procedure_id TEXT REFERENCES procedures(id),
    started_at DATETIME,
    completed_at DATETIME,
    success BOOLEAN,
    context JSON,                   -- Input conditions
    steps_taken JSON,               -- Actual execution path
    outcome JSON,                   -- Results
    learnings TEXT                  -- What was learned
);

-- Full-text search
CREATE VIRTUAL TABLE content_fts USING fts5(
    entity_id,
    content,
    content_type,
    tokenize='porter'
);

-- Indexes
CREATE INDEX idx_entities_type ON entities(type);
CREATE INDEX idx_observations_entity ON observations(entity_id);
CREATE INDEX idx_relations_from ON relations(from_entity);
CREATE INDEX idx_relations_to ON relations(to_entity);
CREATE INDEX idx_procedures_domain ON procedures(domain);
```

### 2.2 Vector Storage: Local Embeddings

For semantic search, use a local vector database. Two recommended options:

**Option A: ChromaDB (Simpler, Python-native)**

```python
import chromadb
from chromadb.config import Settings

# Persistent local storage
client = chromadb.Client(Settings(
    chroma_db_impl="duckdb+parquet",
    persist_directory="./knowledge_base/vectors",
    anonymized_telemetry=False
))

# Collections for different knowledge types
facts_collection = client.get_or_create_collection(
    name="facts",
    metadata={"hnsw:space": "cosine"}
)

procedures_collection = client.get_or_create_collection(
    name="procedures",
    metadata={"hnsw:space": "cosine"}
)
```

**Option B: FAISS (More performant, requires more setup)**

```python
import faiss
import numpy as np
import json

class LocalVectorStore:
    def __init__(self, dimension=768, index_path="./knowledge_base/vectors"):
        self.dimension = dimension
        self.index_path = index_path
        self.index = faiss.IndexFlatIP(dimension)  # Inner product (cosine after normalization)
        self.metadata = []
        
    def add(self, embeddings, metadata_list):
        # Normalize for cosine similarity
        faiss.normalize_L2(embeddings)
        self.index.add(embeddings)
        self.metadata.extend(metadata_list)
        
    def search(self, query_embedding, k=5):
        faiss.normalize_L2(query_embedding.reshape(1, -1))
        distances, indices = self.index.search(query_embedding.reshape(1, -1), k)
        return [(self.metadata[i], distances[0][j]) 
                for j, i in enumerate(indices[0]) if i != -1]
    
    def save(self):
        faiss.write_index(self.index, f"{self.index_path}/index.faiss")
        with open(f"{self.index_path}/metadata.json", "w") as f:
            json.dump(self.metadata, f)
```

### 2.3 Graph Storage: Knowledge Relations

For relationship modeling and pathfinding, use a local graph structure:

**Option A: JSONL-based Graph (Simple, portable)**

```python
# entities.jsonl - One entity per line
{"id": "e_001", "type": "concept", "name": "machine_learning", "labels": ["technology", "ai"]}
{"id": "e_002", "type": "concept", "name": "neural_networks", "labels": ["technology", "ai"]}

# relations.jsonl - One relation per line  
{"from": "e_002", "to": "e_001", "type": "is_subset_of", "weight": 1.0}
```

**Option B: NetworkX with Persistence**

```python
import networkx as nx
import json

class KnowledgeGraph:
    def __init__(self, path="./knowledge_base/graph"):
        self.path = path
        self.graph = nx.DiGraph()
        
    def add_entity(self, entity_id, entity_type, name, **attributes):
        self.graph.add_node(entity_id, type=entity_type, name=name, **attributes)
        
    def add_relation(self, from_id, to_id, relation_type, **attributes):
        self.graph.add_edge(from_id, to_id, relation=relation_type, **attributes)
        
    def find_path(self, source, target):
        """Pathfinding between concepts"""
        try:
            return nx.shortest_path(self.graph, source, target)
        except nx.NetworkXNoPath:
            return None
            
    def get_related(self, entity_id, relation_types=None, depth=1):
        """Get entities related within N hops"""
        if depth == 1:
            neighbors = list(self.graph.successors(entity_id))
            if relation_types:
                neighbors = [n for n in neighbors 
                           if self.graph[entity_id][n].get('relation') in relation_types]
            return neighbors
        # BFS for deeper traversal
        visited = set()
        queue = [(entity_id, 0)]
        results = []
        while queue:
            node, d = queue.pop(0)
            if d > depth or node in visited:
                continue
            visited.add(node)
            if d > 0:
                results.append(node)
            for neighbor in self.graph.successors(node):
                queue.append((neighbor, d + 1))
        return results
    
    def save(self):
        data = nx.node_link_data(self.graph)
        with open(f"{self.path}/graph.json", "w") as f:
            json.dump(data, f, indent=2)
            
    def load(self):
        with open(f"{self.path}/graph.json", "r") as f:
            data = json.load(f)
        self.graph = nx.node_link_graph(data)
```

---

## Part 3: Knowledge Representation Schemas

### 3.1 Declarative Knowledge (Facts)

Store facts as structured observations with provenance:

```yaml
# content/facts/technology/llm_context_windows.yaml
---
id: fact_001
type: fact
domain: technology/llm
subject: claude-3
predicate: has_context_window
object: 200000 tokens
confidence: 0.95
source: anthropic_documentation
observed_at: 2024-01-15
valid_from: 2024-03-01
tags:
  - llm
  - context_window
  - claude
related_facts:
  - fact_002  # GPT-4 context window
  - fact_003  # Gemini context window
```

### 3.2 Procedural Knowledge (How-To)

Structure procedures using a formal schema inspired by PKO (Procedural Knowledge Ontology):

```yaml
# content/procedures/coding/debug_python_error.yaml
---
id: proc_001
name: debug_python_error
version: 1.2
domain: coding/python
description: >
  Systematic approach to debugging Python runtime errors
  
trigger_conditions:
  - pattern: ".*Error:.*"
  - pattern: "Traceback.*"
  
preconditions:
  required:
    - python_environment_available
    - error_message_captured
  optional:
    - source_code_accessible
    - debugger_available

steps:
  - id: step_1
    action: extract_error_type
    description: "Identify the exception class"
    inputs:
      - error_message
    outputs:
      - exception_type
      - line_number
      - file_path
    decision_point: false
    
  - id: step_2
    action: categorize_error
    description: "Determine error category"
    inputs:
      - exception_type
    outputs:
      - category  # syntax, runtime, logic, import, type
    decision_point: true
    branches:
      syntax_error:
        next_step: step_3a
      import_error:
        next_step: step_3b
      runtime_error:
        next_step: step_3c
        
  - id: step_3a
    action: fix_syntax
    description: "Check for common syntax issues"
    substeps:
      - check_indentation
      - check_brackets_parens
      - check_colons
      - check_string_quotes
    outputs:
      - fix_suggestion
      
  - id: step_3b
    action: resolve_import
    description: "Fix import issues"
    substeps:
      - check_module_installed
      - check_virtual_environment
      - check_pythonpath
      - check_circular_imports
    outputs:
      - fix_suggestion
      
  - id: step_3c
    action: debug_runtime
    description: "Debug runtime errors"
    substeps:
      - reproduce_minimal
      - add_debug_prints
      - use_debugger
      - check_variable_types
    outputs:
      - root_cause
      - fix_suggestion

postconditions:
  success:
    - error_resolved
  failure_modes:
    - error_persists
    - new_error_introduced
    
success_metrics:
  - error_no_longer_occurs
  - tests_pass
  
variations:
  - id: var_1
    condition: "using_pytest"
    modifications:
      - "Use pytest --pdb for interactive debugging"
  - id: var_2
    condition: "using_jupyter"
    modifications:
      - "Use %debug magic command"

metadata:
  created_at: 2024-01-01
  updated_at: 2024-06-15
  execution_count: 47
  success_rate: 0.89
  avg_completion_time: "15 minutes"
  
related_procedures:
  - proc_002  # write_unit_tests
  - proc_003  # code_review
```

### 3.3 Pathfinding Knowledge (Goal-Action Mapping)

Model goal hierarchies and action sequences:

```yaml
# content/paths/master_paths.yaml
---
goal_hierarchies:
  - id: goal_001
    name: build_web_application
    type: composite_goal
    domain: software_development
    
    subgoals:
      - id: sg_001
        name: setup_project
        sequence: 1
        required: true
        procedures:
          - proc_init_git
          - proc_setup_venv
          - proc_install_deps
          
      - id: sg_002
        name: implement_backend
        sequence: 2
        required: true
        depends_on: [sg_001]
        subgoals:
          - design_api
          - implement_models
          - implement_routes
          - add_authentication
          
      - id: sg_003
        name: implement_frontend
        sequence: 3
        required: true
        depends_on: [sg_001]
        parallel_with: [sg_002]
        
      - id: sg_004
        name: deploy
        sequence: 4
        required: true
        depends_on: [sg_002, sg_003]
        
    success_criteria:
      - application_accessible
      - all_features_functional
      - tests_passing
      
    common_blockers:
      - dependency_conflicts
      - environment_issues
      - api_design_changes
      
    estimated_effort: "2-4 weeks"
```

---

## Part 4: Accumulation & Learning Patterns

### 4.1 Observation Ingestion Pipeline

```python
from datetime import datetime
import hashlib
import json

class KnowledgeAccumulator:
    def __init__(self, db_path, vector_store, graph):
        self.db = sqlite3.connect(db_path)
        self.vectors = vector_store
        self.graph = graph
        self.embedder = SentenceTransformer('all-MiniLM-L6-v2')
        
    def ingest_observation(self, content, entity_type, source, metadata=None):
        """Add a new observation to the knowledge base"""
        # Generate IDs
        content_hash = hashlib.sha256(content.encode()).hexdigest()[:12]
        obs_id = f"obs_{content_hash}_{int(datetime.now().timestamp())}"
        
        # Check for duplicates (semantic similarity)
        embedding = self.embedder.encode(content)
        similar = self.vectors.search(embedding, k=3)
        if similar and similar[0][1] > 0.95:  # Very high similarity
            return {"status": "duplicate", "similar_to": similar[0][0]}
            
        # Extract entities (simple NER or pattern matching)
        entities = self._extract_entities(content)
        
        # Store in SQLite
        cursor = self.db.cursor()
        cursor.execute("""
            INSERT INTO observations (id, content, observation_type, source, created_at)
            VALUES (?, ?, ?, ?, ?)
        """, (obs_id, content, entity_type, source, datetime.now()))
        
        # Store embedding
        self.vectors.add(
            embeddings=embedding.reshape(1, -1),
            metadata_list=[{"id": obs_id, "type": entity_type, "content": content[:200]}]
        )
        
        # Update graph with any entity relations
        for entity in entities:
            self.graph.add_entity(entity['id'], entity['type'], entity['name'])
            self.graph.add_relation(obs_id, entity['id'], 'mentions')
            
        self.db.commit()
        return {"status": "added", "id": obs_id}
    
    def learn_from_execution(self, procedure_id, execution_trace):
        """Update procedural knowledge based on execution results"""
        cursor = self.db.cursor()
        
        # Log the execution
        trace_id = f"trace_{int(datetime.now().timestamp())}"
        cursor.execute("""
            INSERT INTO execution_traces 
            (id, procedure_id, started_at, completed_at, success, context, steps_taken, outcome, learnings)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            trace_id,
            procedure_id,
            execution_trace['started_at'],
            execution_trace['completed_at'],
            execution_trace['success'],
            json.dumps(execution_trace.get('context', {})),
            json.dumps(execution_trace.get('steps_taken', [])),
            json.dumps(execution_trace.get('outcome', {})),
            execution_trace.get('learnings', '')
        ))
        
        # Update procedure statistics
        cursor.execute("""
            UPDATE procedures 
            SET execution_count = execution_count + 1,
                success_rate = (
                    SELECT AVG(CASE WHEN success THEN 1.0 ELSE 0.0 END)
                    FROM execution_traces 
                    WHERE procedure_id = ?
                ),
                updated_at = ?
            WHERE id = ?
        """, (procedure_id, datetime.now(), procedure_id))
        
        # If success rate drops, flag for review
        cursor.execute("SELECT success_rate FROM procedures WHERE id = ?", (procedure_id,))
        result = cursor.fetchone()
        if result and result[0] < 0.7:
            self._flag_for_review(procedure_id, "Low success rate")
            
        self.db.commit()
```

### 4.2 Knowledge Consolidation

Periodically consolidate and refine knowledge:

```python
class KnowledgeConsolidator:
    def __init__(self, accumulator):
        self.acc = accumulator
        
    def consolidate_facts(self, entity_id):
        """Merge overlapping observations into coherent facts"""
        cursor = self.acc.db.cursor()
        
        # Get all observations for entity
        cursor.execute("""
            SELECT id, content, created_at, confidence 
            FROM observations 
            WHERE entity_id = ?
            ORDER BY created_at DESC
        """, (entity_id,))
        
        observations = cursor.fetchall()
        
        # Cluster similar observations
        embeddings = [self.acc.embedder.encode(obs[1]) for obs in observations]
        clusters = self._cluster_embeddings(embeddings, threshold=0.8)
        
        # For each cluster, create or update a consolidated fact
        for cluster in clusters:
            cluster_obs = [observations[i] for i in cluster]
            consolidated = self._merge_observations(cluster_obs)
            # Store consolidated fact...
            
    def prune_stale_knowledge(self, max_age_days=365):
        """Remove or archive old, unverified knowledge"""
        cursor = self.acc.db.cursor()
        cutoff = datetime.now() - timedelta(days=max_age_days)
        
        # Archive rather than delete
        cursor.execute("""
            INSERT INTO archived_observations
            SELECT * FROM observations 
            WHERE created_at < ? AND confidence < 0.5
        """, (cutoff,))
        
        cursor.execute("""
            DELETE FROM observations 
            WHERE created_at < ? AND confidence < 0.5
        """, (cutoff,))
        
        self.acc.db.commit()
        
    def strengthen_paths(self):
        """Reinforce frequently successful paths"""
        cursor = self.acc.db.cursor()
        
        # Find procedures with high success rates
        cursor.execute("""
            SELECT id, steps FROM procedures 
            WHERE execution_count > 5 AND success_rate > 0.85
        """)
        
        for proc_id, steps in cursor.fetchall():
            steps_data = json.loads(steps)
            # Increase weight of relations in the graph
            for i, step in enumerate(steps_data[:-1]):
                next_step = steps_data[i + 1]
                self.acc.graph.graph[step['id']][next_step['id']]['weight'] *= 1.1
```

---

## Part 5: Query & Retrieval Interface

### 5.1 Multi-Modal Query Engine

```python
class KnowledgeQueryEngine:
    def __init__(self, db_path, vector_store, graph):
        self.db = sqlite3.connect(db_path)
        self.vectors = vector_store
        self.graph = graph
        self.embedder = SentenceTransformer('all-MiniLM-L6-v2')
        
    def query(self, query_text, query_type="auto", limit=10):
        """
        Unified query interface supporting multiple retrieval modes:
        - semantic: Vector similarity search
        - keyword: Full-text search
        - graph: Relationship traversal
        - procedural: Find relevant procedures
        - auto: Combine all methods
        """
        results = []
        
        if query_type in ["semantic", "auto"]:
            semantic_results = self._semantic_search(query_text, limit)
            results.extend([("semantic", r) for r in semantic_results])
            
        if query_type in ["keyword", "auto"]:
            keyword_results = self._keyword_search(query_text, limit)
            results.extend([("keyword", r) for r in keyword_results])
            
        if query_type in ["graph", "auto"]:
            graph_results = self._graph_search(query_text, limit)
            results.extend([("graph", r) for r in graph_results])
            
        if query_type in ["procedural", "auto"]:
            proc_results = self._procedural_search(query_text, limit)
            results.extend([("procedural", r) for r in proc_results])
            
        # Deduplicate and rank
        return self._rank_and_dedupe(results, limit)
        
    def _semantic_search(self, query, limit):
        embedding = self.embedder.encode(query)
        return self.vectors.search(embedding, k=limit)
        
    def _keyword_search(self, query, limit):
        cursor = self.db.cursor()
        cursor.execute("""
            SELECT entity_id, content, rank
            FROM content_fts
            WHERE content_fts MATCH ?
            ORDER BY rank
            LIMIT ?
        """, (query, limit))
        return cursor.fetchall()
        
    def _graph_search(self, query, limit):
        """Find entities and their relationships"""
        # First, find matching entities
        cursor = self.db.cursor()
        cursor.execute("""
            SELECT id, name, type FROM entities
            WHERE name LIKE ? OR id IN (
                SELECT entity_id FROM content_fts WHERE content_fts MATCH ?
            )
            LIMIT ?
        """, (f"%{query}%", query, limit))
        
        entities = cursor.fetchall()
        results = []
        
        for entity in entities:
            # Get related entities
            related = self.graph.get_related(entity[0], depth=2)
            results.append({
                "entity": entity,
                "related": related[:10]
            })
            
        return results
        
    def _procedural_search(self, query, limit):
        """Find procedures matching the query"""
        cursor = self.db.cursor()
        
        # Semantic match on procedure descriptions
        cursor.execute("SELECT id, name, description, domain FROM procedures")
        procedures = cursor.fetchall()
        
        query_emb = self.embedder.encode(query)
        scored = []
        
        for proc in procedures:
            proc_emb = self.embedder.encode(f"{proc[1]} {proc[2]}")
            similarity = np.dot(query_emb, proc_emb) / (
                np.linalg.norm(query_emb) * np.linalg.norm(proc_emb)
            )
            scored.append((similarity, proc))
            
        scored.sort(reverse=True)
        return scored[:limit]
        
    def find_path_to_goal(self, current_state, goal):
        """Pathfinding: Given current state, find procedure sequence to reach goal"""
        # This is where agentic pathfinding happens
        
        # 1. Find goal entity/procedure
        goal_entities = self._find_matching_entities(goal)
        
        # 2. Find current state entities
        current_entities = self._find_matching_entities(current_state)
        
        # 3. Find paths in graph
        paths = []
        for start in current_entities:
            for end in goal_entities:
                path = self.graph.find_path(start[0], end[0])
                if path:
                    paths.append(path)
                    
        # 4. Convert paths to procedure sequences
        procedure_sequences = []
        for path in paths:
            procedures = self._path_to_procedures(path)
            procedure_sequences.append(procedures)
            
        return procedure_sequences
```

### 5.2 MCP Server Interface

For integration with Claude and other AI agents via Model Context Protocol:

```python
# knowledge_mcp_server.py
from mcp.server import Server
from mcp.types import Tool, TextContent

class KnowledgeMCPServer:
    def __init__(self, knowledge_engine):
        self.engine = knowledge_engine
        self.server = Server("knowledge-base")
        self._setup_tools()
        
    def _setup_tools(self):
        @self.server.tool("kb_search")
        async def search(query: str, mode: str = "auto", limit: int = 10):
            """Search the knowledge base"""
            results = self.engine.query(query, query_type=mode, limit=limit)
            return TextContent(text=json.dumps(results, indent=2))
            
        @self.server.tool("kb_add_fact")
        async def add_fact(content: str, entity_type: str, source: str):
            """Add a new fact to the knowledge base"""
            result = self.engine.accumulator.ingest_observation(
                content, entity_type, source
            )
            return TextContent(text=json.dumps(result))
            
        @self.server.tool("kb_get_procedure")
        async def get_procedure(procedure_id: str):
            """Get a procedure by ID"""
            cursor = self.engine.db.cursor()
            cursor.execute(
                "SELECT * FROM procedures WHERE id = ?", 
                (procedure_id,)
            )
            return TextContent(text=json.dumps(cursor.fetchone()))
            
        @self.server.tool("kb_find_path")
        async def find_path(current_state: str, goal: str):
            """Find procedure path from current state to goal"""
            paths = self.engine.find_path_to_goal(current_state, goal)
            return TextContent(text=json.dumps(paths, indent=2))
            
        @self.server.tool("kb_log_execution")
        async def log_execution(procedure_id: str, trace: dict):
            """Log procedure execution for learning"""
            self.engine.accumulator.learn_from_execution(procedure_id, trace)
            return TextContent(text="Execution logged")
```

---

## Part 6: File-Based Knowledge Formats

### 6.1 Markdown with YAML Frontmatter

For human-readable, git-trackable knowledge:

```markdown
---
id: kb_001
type: concept
domain: machine_learning
tags: [transformers, attention, nlp]
created: 2024-01-15
updated: 2024-06-20
confidence: 0.95
relations:
  - type: is_foundation_for
    target: kb_002  # GPT models
  - type: is_foundation_for
    target: kb_003  # BERT models
---

# Transformer Architecture

The Transformer architecture, introduced in "Attention Is All You Need" (2017),
revolutionized sequence modeling by replacing recurrence with self-attention.

## Key Components

1. **Self-Attention Mechanism**: Allows each position to attend to all positions
2. **Multi-Head Attention**: Parallel attention operations for different representations
3. **Positional Encoding**: Injects sequence order information
4. **Feed-Forward Networks**: Applied position-wise after attention

## Applications

- Language models (GPT, BERT, T5)
- Machine translation
- Text summarization
- Code generation

## See Also

- [[attention_mechanism]]
- [[positional_encoding]]
- [[layer_normalization]]
```

### 6.2 YAML Procedure Files

```yaml
# procedures/research/literature_review.yaml
id: proc_lit_review
name: Conduct Literature Review
version: 2.1
domain: research

trigger_patterns:
  - "review literature on"
  - "find papers about"
  - "what does research say about"

inputs:
  required:
    - topic: string
    - scope: enum[narrow, moderate, broad]
  optional:
    - time_range: string  # e.g., "last 5 years"
    - source_types: list[string]

steps:
  - id: define_scope
    action: clarify_research_question
    prompts:
      - "What specific aspect of {topic} are you investigating?"
      - "What is the purpose of this review?"
    outputs: [refined_question, key_terms]

  - id: initial_search
    action: search_databases
    tools:
      - semantic_scholar_api
      - arxiv_api
      - google_scholar
    inputs: [key_terms]
    outputs: [candidate_papers]

  - id: filter_relevance
    action: assess_relevance
    criteria:
      - title_keyword_match > 0.5
      - abstract_relevance > 0.7
      - citation_count > threshold
    outputs: [relevant_papers]

  - id: deep_read
    action: analyze_papers
    for_each: relevant_papers
    extract:
      - main_findings
      - methodology
      - limitations
      - future_work
    outputs: [paper_summaries]

  - id: synthesize
    action: create_synthesis
    inputs: [paper_summaries]
    structure:
      - themes
      - consensus_points
      - controversies
      - gaps
    outputs: [synthesis_document]

success_criteria:
  - minimum_papers_reviewed: 10
  - synthesis_covers_main_themes: true
  
estimated_time: "4-8 hours"
```

---

## Part 7: Implementation Roadmap

### Phase 1: Foundation (Week 1-2)

1. Set up directory structure
2. Initialize SQLite database with schema
3. Implement basic CRUD operations
4. Create markdown ingestion pipeline

### Phase 2: Intelligence (Week 3-4)

1. Add vector storage (ChromaDB or FAISS)
2. Implement semantic search
3. Build knowledge graph layer
4. Create basic query interface

### Phase 3: Procedures (Week 5-6)

1. Design procedure schema
2. Build procedure storage and retrieval
3. Implement execution logging
4. Add learning from executions

### Phase 4: Integration (Week 7-8)

1. Build MCP server interface
2. Create CLI tools for management
3. Add export/import functionality
4. Implement backup and sync

### Phase 5: Refinement (Ongoing)

1. Knowledge consolidation routines
2. Path optimization
3. Confidence scoring improvements
4. Performance optimization

---

## Part 8: Tools & Technologies Summary

| Component | Recommended Tool | Alternative |
|-----------|-----------------|-------------|
| Structured Storage | SQLite + FTS5 | DuckDB |
| Vector Storage | ChromaDB | FAISS, LanceDB |
| Graph Storage | NetworkX + JSON | Neo4j (if scale needed) |
| Embeddings | all-MiniLM-L6-v2 | all-mpnet-base-v2 |
| File Format | Markdown + YAML | JSON-LD |
| MCP Interface | Official MCP SDK | Custom REST API |
| Version Control | Git | - |

---

## Appendix A: Quick Start Script

```bash
#!/bin/bash
# Initialize a new knowledge base

KB_PATH="${1:-./knowledge_base}"

mkdir -p "$KB_PATH"/{content/{facts,procedures,observations,episodes},vectors,graph,schemas}

# Initialize SQLite database
sqlite3 "$KB_PATH/core.db" << 'EOF'
-- [Insert schema from Section 2.1]
EOF

# Create initial schema files
cat > "$KB_PATH/schemas/entities.yaml" << 'EOF'
entity_types:
  - concept
  - person
  - organization
  - tool
  - procedure
  - goal
  - fact
EOF

echo "Knowledge base initialized at $KB_PATH"
```

---

## Appendix B: Example Queries

```python
# Find how to accomplish a goal
paths = engine.find_path_to_goal(
    current_state="have python script with bug",
    goal="working tested code"
)

# Search for related concepts
results = engine.query(
    "transformer attention mechanism",
    query_type="semantic",
    limit=10
)

# Get procedure for a task
procedure = engine.get_procedure_for_task(
    "debug python runtime error"
)

# Log execution for learning
engine.log_execution(
    procedure_id="proc_001",
    trace={
        "started_at": "2024-01-15T10:00:00",
        "completed_at": "2024-01-15T10:15:00",
        "success": True,
        "steps_taken": ["step_1", "step_2", "step_3c"],
        "learnings": "TypeError was due to None value in list comprehension"
    }
)
```

---

This framework provides a foundation for building a perpetually-accumulating, locally-stored knowledge system that can support agentic pathfinding and process knowledge engineering across any AI system, not tied to specific instances or platforms.
