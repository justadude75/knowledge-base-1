"""
Local Knowledge Base for Agentic Pathfinding & Process Knowledge Engineering

A perpetually-accumulating, locally-stored knowledge system that supports:
- Declarative knowledge (facts)
- Procedural knowledge (how-to)
- Relational knowledge (graphs)
- Semantic search (vectors)
"""

import sqlite3
import json
import hashlib
import os
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional, List, Dict, Any, Tuple
from dataclasses import dataclass, asdict
import yaml

# Optional imports - gracefully handle if not installed
try:
    import numpy as np
    HAS_NUMPY = True
except ImportError:
    HAS_NUMPY = False
    
try:
    from sentence_transformers import SentenceTransformer
    HAS_EMBEDDINGS = True
except ImportError:
    HAS_EMBEDDINGS = False

try:
    import networkx as nx
    HAS_NETWORKX = True
except ImportError:
    HAS_NETWORKX = False


@dataclass
class Entity:
    """Represents a knowledge entity (concept, person, tool, etc.)"""
    id: str
    type: str
    name: str
    metadata: Optional[Dict] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    confidence: float = 1.0
    source: Optional[str] = None


@dataclass
class Observation:
    """An atomic piece of information about an entity"""
    id: str
    entity_id: Optional[str]
    content: str
    observation_type: str  # fact, inference, hypothesis
    source: Optional[str] = None
    confidence: float = 1.0
    created_at: Optional[str] = None
    valid_from: Optional[str] = None
    valid_until: Optional[str] = None


@dataclass
class Relation:
    """A directed relationship between entities"""
    id: str
    from_entity: str
    to_entity: str
    relation_type: str
    weight: float = 1.0
    metadata: Optional[Dict] = None
    created_at: Optional[str] = None


@dataclass
class Procedure:
    """Procedural knowledge - how to accomplish tasks"""
    id: str
    name: str
    domain: str
    description: str
    steps: List[Dict]
    preconditions: Optional[Dict] = None
    postconditions: Optional[Dict] = None
    success_criteria: Optional[List[str]] = None
    variations: Optional[List[Dict]] = None
    execution_count: int = 0
    success_rate: Optional[float] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class KnowledgeBase:
    """
    Main interface for the local knowledge base.
    
    Supports multiple storage backends:
    - SQLite for structured data
    - JSON files for human-readable content
    - Optional: Vector store for semantic search
    - Optional: NetworkX for graph operations
    """
    
    def __init__(self, base_path: str = "./knowledge_base"):
        self.base_path = Path(base_path)
        self._setup_directories()
        self._init_database()
        self._init_optional_components()
        
    def _setup_directories(self):
        """Create directory structure"""
        dirs = [
            "content/facts",
            "content/procedures", 
            "content/observations",
            "content/episodes",
            "vectors",
            "graph",
            "schemas",
            "backups"
        ]
        for d in dirs:
            (self.base_path / d).mkdir(parents=True, exist_ok=True)
            
    def _init_database(self):
        """Initialize SQLite database with schema"""
        self.db_path = self.base_path / "core.db"
        self.db = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        
        schema = """
        -- Core entity registry
        CREATE TABLE IF NOT EXISTS entities (
            id TEXT PRIMARY KEY,
            type TEXT NOT NULL,
            name TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            source TEXT,
            confidence REAL DEFAULT 1.0,
            metadata JSON
        );
        
        -- Observations (atomic facts about entities)
        CREATE TABLE IF NOT EXISTS observations (
            id TEXT PRIMARY KEY,
            entity_id TEXT,
            content TEXT NOT NULL,
            observation_type TEXT,
            valid_from DATETIME,
            valid_until DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            source TEXT,
            confidence REAL DEFAULT 1.0,
            embedding_id TEXT,
            FOREIGN KEY (entity_id) REFERENCES entities(id)
        );
        
        -- Relations between entities
        CREATE TABLE IF NOT EXISTS relations (
            id TEXT PRIMARY KEY,
            from_entity TEXT NOT NULL,
            to_entity TEXT NOT NULL,
            relation_type TEXT NOT NULL,
            weight REAL DEFAULT 1.0,
            metadata JSON,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (from_entity) REFERENCES entities(id),
            FOREIGN KEY (to_entity) REFERENCES entities(id)
        );
        
        -- Procedures (how-to knowledge)
        CREATE TABLE IF NOT EXISTS procedures (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            domain TEXT,
            description TEXT,
            preconditions JSON,
            postconditions JSON,
            steps JSON,
            variations JSON,
            success_criteria JSON,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            execution_count INTEGER DEFAULT 0,
            success_rate REAL
        );
        
        -- Execution traces for learning
        CREATE TABLE IF NOT EXISTS execution_traces (
            id TEXT PRIMARY KEY,
            procedure_id TEXT,
            started_at DATETIME,
            completed_at DATETIME,
            success BOOLEAN,
            context JSON,
            steps_taken JSON,
            outcome JSON,
            learnings TEXT,
            FOREIGN KEY (procedure_id) REFERENCES procedures(id)
        );
        
        -- Full-text search index
        CREATE VIRTUAL TABLE IF NOT EXISTS content_fts USING fts5(
            source_id,
            content,
            content_type,
            tokenize='porter'
        );
        
        -- Indexes
        CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
        CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
        CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity);
        CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity);
        CREATE INDEX IF NOT EXISTS idx_procedures_domain ON procedures(domain);
        """
        
        self.db.executescript(schema)
        self.db.commit()
        
    def _init_optional_components(self):
        """Initialize optional components (embeddings, graph)"""
        self.embedder = None
        self.graph = None
        self.vectors = None
        
        # Try to initialize sentence transformer for embeddings
        if HAS_EMBEDDINGS:
            try:
                self.embedder = SentenceTransformer('all-MiniLM-L6-v2')
            except Exception as e:
                print(f"Warning: Could not load embeddings model: {e}")
                
        # Try to initialize NetworkX graph
        if HAS_NETWORKX:
            self.graph = nx.DiGraph()
            self._load_graph()
            
    def _load_graph(self):
        """Load graph from disk if exists"""
        graph_path = self.base_path / "graph" / "graph.json"
        if graph_path.exists():
            with open(graph_path) as f:
                data = json.load(f)
                self.graph = nx.node_link_graph(data)
                
    def _save_graph(self):
        """Persist graph to disk"""
        if self.graph is not None:
            graph_path = self.base_path / "graph" / "graph.json"
            data = nx.node_link_data(self.graph)
            with open(graph_path, 'w') as f:
                json.dump(data, f, indent=2)
                
    # ==================== Entity Operations ====================
    
    def add_entity(self, entity: Entity) -> str:
        """Add or update an entity"""
        cursor = self.db.cursor()
        
        now = datetime.now().isoformat()
        entity.created_at = entity.created_at or now
        entity.updated_at = now
        
        cursor.execute("""
            INSERT OR REPLACE INTO entities 
            (id, type, name, created_at, updated_at, source, confidence, metadata)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            entity.id, entity.type, entity.name,
            entity.created_at, entity.updated_at,
            entity.source, entity.confidence,
            json.dumps(entity.metadata) if entity.metadata else None
        ))
        
        # Add to graph if available
        if self.graph is not None:
            self.graph.add_node(entity.id, **asdict(entity))
            
        self.db.commit()
        return entity.id
        
    def get_entity(self, entity_id: str) -> Optional[Entity]:
        """Retrieve an entity by ID"""
        cursor = self.db.cursor()
        cursor.execute("SELECT * FROM entities WHERE id = ?", (entity_id,))
        row = cursor.fetchone()
        
        if row:
            return Entity(
                id=row['id'],
                type=row['type'],
                name=row['name'],
                created_at=row['created_at'],
                updated_at=row['updated_at'],
                source=row['source'],
                confidence=row['confidence'],
                metadata=json.loads(row['metadata']) if row['metadata'] else None
            )
        return None
        
    def find_entities(self, 
                      entity_type: Optional[str] = None,
                      name_pattern: Optional[str] = None,
                      limit: int = 100) -> List[Entity]:
        """Search for entities"""
        cursor = self.db.cursor()
        
        query = "SELECT * FROM entities WHERE 1=1"
        params = []
        
        if entity_type:
            query += " AND type = ?"
            params.append(entity_type)
            
        if name_pattern:
            query += " AND name LIKE ?"
            params.append(f"%{name_pattern}%")
            
        query += f" LIMIT {limit}"
        
        cursor.execute(query, params)
        
        return [
            Entity(
                id=row['id'],
                type=row['type'],
                name=row['name'],
                created_at=row['created_at'],
                updated_at=row['updated_at'],
                source=row['source'],
                confidence=row['confidence'],
                metadata=json.loads(row['metadata']) if row['metadata'] else None
            )
            for row in cursor.fetchall()
        ]
        
    # ==================== Observation Operations ====================
    
    def add_observation(self, observation: Observation) -> str:
        """Add a new observation"""
        cursor = self.db.cursor()
        
        # Generate ID if not provided
        if not observation.id:
            content_hash = hashlib.sha256(observation.content.encode()).hexdigest()[:12]
            observation.id = f"obs_{content_hash}_{int(datetime.now().timestamp())}"
            
        observation.created_at = observation.created_at or datetime.now().isoformat()
        
        cursor.execute("""
            INSERT INTO observations 
            (id, entity_id, content, observation_type, source, confidence, 
             created_at, valid_from, valid_until)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            observation.id, observation.entity_id, observation.content,
            observation.observation_type, observation.source, observation.confidence,
            observation.created_at, observation.valid_from, observation.valid_until
        ))
        
        # Add to full-text search index
        cursor.execute("""
            INSERT INTO content_fts (source_id, content, content_type)
            VALUES (?, ?, 'observation')
        """, (observation.id, observation.content))
        
        self.db.commit()
        return observation.id
        
    def get_observations(self, 
                         entity_id: Optional[str] = None,
                         observation_type: Optional[str] = None,
                         limit: int = 100) -> List[Observation]:
        """Get observations, optionally filtered"""
        cursor = self.db.cursor()
        
        query = "SELECT * FROM observations WHERE 1=1"
        params = []
        
        if entity_id:
            query += " AND entity_id = ?"
            params.append(entity_id)
            
        if observation_type:
            query += " AND observation_type = ?"
            params.append(observation_type)
            
        query += f" ORDER BY created_at DESC LIMIT {limit}"
        
        cursor.execute(query, params)
        
        return [
            Observation(
                id=row['id'],
                entity_id=row['entity_id'],
                content=row['content'],
                observation_type=row['observation_type'],
                source=row['source'],
                confidence=row['confidence'],
                created_at=row['created_at'],
                valid_from=row['valid_from'],
                valid_until=row['valid_until']
            )
            for row in cursor.fetchall()
        ]
        
    # ==================== Relation Operations ====================
    
    def add_relation(self, relation: Relation) -> str:
        """Add a relationship between entities"""
        cursor = self.db.cursor()
        
        if not relation.id:
            relation.id = f"rel_{relation.from_entity}_{relation.to_entity}_{relation.relation_type}"
            
        relation.created_at = relation.created_at or datetime.now().isoformat()
        
        cursor.execute("""
            INSERT OR REPLACE INTO relations 
            (id, from_entity, to_entity, relation_type, weight, metadata, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            relation.id, relation.from_entity, relation.to_entity,
            relation.relation_type, relation.weight,
            json.dumps(relation.metadata) if relation.metadata else None,
            relation.created_at
        ))
        
        # Add to graph
        if self.graph is not None:
            self.graph.add_edge(
                relation.from_entity, relation.to_entity,
                relation=relation.relation_type,
                weight=relation.weight
            )
            
        self.db.commit()
        return relation.id
        
    def get_related(self, 
                    entity_id: str, 
                    relation_types: Optional[List[str]] = None,
                    direction: str = "outgoing") -> List[Tuple[str, str]]:
        """Get related entities"""
        cursor = self.db.cursor()
        
        if direction == "outgoing":
            query = "SELECT to_entity, relation_type FROM relations WHERE from_entity = ?"
        elif direction == "incoming":
            query = "SELECT from_entity, relation_type FROM relations WHERE to_entity = ?"
        else:  # both
            query = """
                SELECT to_entity as entity, relation_type FROM relations WHERE from_entity = ?
                UNION
                SELECT from_entity as entity, relation_type FROM relations WHERE to_entity = ?
            """
            
        params = [entity_id] if direction != "both" else [entity_id, entity_id]
        
        if relation_types:
            placeholders = ','.join(['?' for _ in relation_types])
            query = f"SELECT * FROM ({query}) WHERE relation_type IN ({placeholders})"
            params.extend(relation_types)
            
        cursor.execute(query, params)
        return [(row[0], row[1]) for row in cursor.fetchall()]
        
    # ==================== Procedure Operations ====================
    
    def add_procedure(self, procedure: Procedure) -> str:
        """Add or update a procedure"""
        cursor = self.db.cursor()
        
        now = datetime.now().isoformat()
        procedure.created_at = procedure.created_at or now
        procedure.updated_at = now
        
        cursor.execute("""
            INSERT OR REPLACE INTO procedures 
            (id, name, domain, description, preconditions, postconditions,
             steps, variations, success_criteria, created_at, updated_at,
             execution_count, success_rate)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            procedure.id, procedure.name, procedure.domain, procedure.description,
            json.dumps(procedure.preconditions),
            json.dumps(procedure.postconditions),
            json.dumps(procedure.steps),
            json.dumps(procedure.variations),
            json.dumps(procedure.success_criteria),
            procedure.created_at, procedure.updated_at,
            procedure.execution_count, procedure.success_rate
        ))
        
        # Add to FTS
        cursor.execute("""
            INSERT OR REPLACE INTO content_fts (source_id, content, content_type)
            VALUES (?, ?, 'procedure')
        """, (procedure.id, f"{procedure.name} {procedure.description}"))
        
        # Save as YAML file for human readability
        proc_path = self.base_path / "content" / "procedures" / f"{procedure.id}.yaml"
        with open(proc_path, 'w') as f:
            yaml.dump(asdict(procedure), f, default_flow_style=False)
            
        self.db.commit()
        return procedure.id
        
    def get_procedure(self, procedure_id: str) -> Optional[Procedure]:
        """Get a procedure by ID"""
        cursor = self.db.cursor()
        cursor.execute("SELECT * FROM procedures WHERE id = ?", (procedure_id,))
        row = cursor.fetchone()
        
        if row:
            return Procedure(
                id=row['id'],
                name=row['name'],
                domain=row['domain'],
                description=row['description'],
                preconditions=json.loads(row['preconditions']) if row['preconditions'] else None,
                postconditions=json.loads(row['postconditions']) if row['postconditions'] else None,
                steps=json.loads(row['steps']) if row['steps'] else [],
                variations=json.loads(row['variations']) if row['variations'] else None,
                success_criteria=json.loads(row['success_criteria']) if row['success_criteria'] else None,
                created_at=row['created_at'],
                updated_at=row['updated_at'],
                execution_count=row['execution_count'],
                success_rate=row['success_rate']
            )
        return None
        
    def find_procedures(self,
                        domain: Optional[str] = None,
                        query: Optional[str] = None,
                        limit: int = 20) -> List[Procedure]:
        """Search for procedures"""
        cursor = self.db.cursor()
        
        if query:
            # Use FTS for query
            cursor.execute("""
                SELECT p.* FROM procedures p
                JOIN content_fts fts ON p.id = fts.source_id
                WHERE fts.content_fts MATCH ? AND fts.content_type = 'procedure'
                LIMIT ?
            """, (query, limit))
        else:
            sql = "SELECT * FROM procedures WHERE 1=1"
            params = []
            
            if domain:
                sql += " AND domain LIKE ?"
                params.append(f"%{domain}%")
                
            sql += f" LIMIT {limit}"
            cursor.execute(sql, params)
            
        return [
            Procedure(
                id=row['id'],
                name=row['name'],
                domain=row['domain'],
                description=row['description'],
                steps=json.loads(row['steps']) if row['steps'] else [],
                execution_count=row['execution_count'],
                success_rate=row['success_rate']
            )
            for row in cursor.fetchall()
        ]
        
    def log_execution(self, 
                      procedure_id: str, 
                      success: bool,
                      context: Dict = None,
                      steps_taken: List[str] = None,
                      outcome: Dict = None,
                      learnings: str = None):
        """Log procedure execution for learning"""
        cursor = self.db.cursor()
        
        trace_id = f"trace_{procedure_id}_{int(datetime.now().timestamp())}"
        now = datetime.now().isoformat()
        
        cursor.execute("""
            INSERT INTO execution_traces 
            (id, procedure_id, started_at, completed_at, success, context, 
             steps_taken, outcome, learnings)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            trace_id, procedure_id, now, now, success,
            json.dumps(context), json.dumps(steps_taken),
            json.dumps(outcome), learnings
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
        """, (procedure_id, now, procedure_id))
        
        self.db.commit()
        return trace_id
        
    # ==================== Search Operations ====================
    
    def search(self, 
               query: str, 
               search_type: str = "all",
               limit: int = 20) -> Dict[str, List]:
        """
        Unified search across all knowledge types.
        
        search_type: 'all', 'entities', 'observations', 'procedures', 'semantic'
        """
        results = {}
        
        if search_type in ["all", "entities"]:
            results["entities"] = self.find_entities(name_pattern=query, limit=limit)
            
        if search_type in ["all", "observations"]:
            cursor = self.db.cursor()
            cursor.execute("""
                SELECT o.* FROM observations o
                JOIN content_fts fts ON o.id = fts.source_id
                WHERE fts.content_fts MATCH ? AND fts.content_type = 'observation'
                LIMIT ?
            """, (query, limit))
            results["observations"] = [dict(row) for row in cursor.fetchall()]
            
        if search_type in ["all", "procedures"]:
            results["procedures"] = self.find_procedures(query=query, limit=limit)
            
        if search_type == "semantic" and self.embedder is not None:
            results["semantic"] = self._semantic_search(query, limit)
            
        return results
        
    def _semantic_search(self, query: str, limit: int) -> List[Dict]:
        """Perform semantic similarity search (requires embeddings)"""
        if not HAS_EMBEDDINGS or self.embedder is None:
            return []
            
        # This is a simplified version - for production, use a proper vector store
        query_embedding = self.embedder.encode(query)
        
        # Get all observations and compute similarity
        cursor = self.db.cursor()
        cursor.execute("SELECT id, content FROM observations LIMIT 1000")
        
        results = []
        for row in cursor.fetchall():
            content_embedding = self.embedder.encode(row['content'])
            similarity = float(np.dot(query_embedding, content_embedding) / (
                np.linalg.norm(query_embedding) * np.linalg.norm(content_embedding)
            ))
            results.append({
                "id": row['id'],
                "content": row['content'][:200],
                "similarity": similarity
            })
            
        results.sort(key=lambda x: x['similarity'], reverse=True)
        return results[:limit]
        
    # ==================== Pathfinding Operations ====================
    
    def find_path(self, 
                  from_entity: str, 
                  to_entity: str) -> Optional[List[str]]:
        """Find path between two entities in the knowledge graph"""
        if self.graph is None or not HAS_NETWORKX:
            # Fall back to SQL-based path finding
            return self._sql_path_find(from_entity, to_entity)
            
        try:
            return nx.shortest_path(self.graph, from_entity, to_entity)
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            return None
            
    def _sql_path_find(self, from_entity: str, to_entity: str, max_depth: int = 5) -> Optional[List[str]]:
        """Simple BFS path finding using SQL"""
        cursor = self.db.cursor()
        
        visited = set()
        queue = [(from_entity, [from_entity])]
        
        while queue:
            current, path = queue.pop(0)
            
            if current == to_entity:
                return path
                
            if current in visited or len(path) > max_depth:
                continue
                
            visited.add(current)
            
            cursor.execute(
                "SELECT to_entity FROM relations WHERE from_entity = ?",
                (current,)
            )
            
            for row in cursor.fetchall():
                if row[0] not in visited:
                    queue.append((row[0], path + [row[0]]))
                    
        return None
        
    def get_procedure_path(self, 
                           current_state: str, 
                           goal: str) -> List[Procedure]:
        """Find sequence of procedures to go from current state to goal"""
        # This is a simplified version - real implementation would use
        # more sophisticated planning algorithms
        
        # 1. Find procedures that match current state preconditions
        # 2. Find procedures that lead toward goal
        # 3. Chain them together
        
        cursor = self.db.cursor()
        
        # Find procedures mentioning the current state or goal
        cursor.execute("""
            SELECT * FROM procedures 
            WHERE description LIKE ? OR description LIKE ?
            ORDER BY success_rate DESC
        """, (f"%{current_state}%", f"%{goal}%"))
        
        candidates = [
            Procedure(
                id=row['id'],
                name=row['name'],
                domain=row['domain'],
                description=row['description'],
                steps=json.loads(row['steps']) if row['steps'] else [],
                success_rate=row['success_rate']
            )
            for row in cursor.fetchall()
        ]
        
        return candidates
        
    # ==================== Persistence Operations ====================
    
    def save(self):
        """Persist all in-memory state"""
        self.db.commit()
        self._save_graph()
        
    def backup(self, backup_name: Optional[str] = None):
        """Create a backup of the knowledge base"""
        import shutil
        
        backup_name = backup_name or datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_path = self.base_path / "backups" / backup_name
        backup_path.mkdir(parents=True, exist_ok=True)
        
        # Backup database
        shutil.copy(self.db_path, backup_path / "core.db")
        
        # Backup content
        shutil.copytree(
            self.base_path / "content",
            backup_path / "content",
            dirs_exist_ok=True
        )
        
        # Backup graph
        if (self.base_path / "graph" / "graph.json").exists():
            shutil.copy(
                self.base_path / "graph" / "graph.json",
                backup_path / "graph.json"
            )
            
        return str(backup_path)
        
    def export_to_markdown(self, output_path: str):
        """Export knowledge base to markdown files"""
        output = Path(output_path)
        output.mkdir(parents=True, exist_ok=True)
        
        # Export entities
        entities_dir = output / "entities"
        entities_dir.mkdir(exist_ok=True)
        
        for entity in self.find_entities(limit=10000):
            entity_file = entities_dir / f"{entity.type}_{entity.id}.md"
            with open(entity_file, 'w') as f:
                f.write(f"---\n")
                f.write(f"id: {entity.id}\n")
                f.write(f"type: {entity.type}\n")
                f.write(f"name: {entity.name}\n")
                f.write(f"confidence: {entity.confidence}\n")
                f.write(f"---\n\n")
                f.write(f"# {entity.name}\n\n")
                
                # Add observations
                observations = self.get_observations(entity_id=entity.id)
                if observations:
                    f.write("## Observations\n\n")
                    for obs in observations:
                        f.write(f"- {obs.content}\n")
                        
                # Add relations
                relations = self.get_related(entity.id)
                if relations:
                    f.write("\n## Related\n\n")
                    for rel_id, rel_type in relations:
                        f.write(f"- {rel_type}: [[{rel_id}]]\n")
                        
    def close(self):
        """Clean up resources"""
        self.save()
        self.db.close()


# ==================== CLI Interface ====================

def main():
    """Command-line interface for knowledge base"""
    import argparse
    
    parser = argparse.ArgumentParser(description="Local Knowledge Base CLI")
    parser.add_argument("--path", default="./knowledge_base", help="Knowledge base path")
    
    subparsers = parser.add_subparsers(dest="command")
    
    # Init command
    subparsers.add_parser("init", help="Initialize a new knowledge base")
    
    # Add entity
    add_entity = subparsers.add_parser("add-entity", help="Add an entity")
    add_entity.add_argument("--id", required=True)
    add_entity.add_argument("--type", required=True)
    add_entity.add_argument("--name", required=True)
    
    # Add observation
    add_obs = subparsers.add_parser("add-observation", help="Add an observation")
    add_obs.add_argument("--content", required=True)
    add_obs.add_argument("--type", default="fact")
    add_obs.add_argument("--entity", help="Related entity ID")
    
    # Search
    search_cmd = subparsers.add_parser("search", help="Search knowledge base")
    search_cmd.add_argument("query")
    search_cmd.add_argument("--type", default="all")
    
    # Export
    export_cmd = subparsers.add_parser("export", help="Export to markdown")
    export_cmd.add_argument("--output", default="./kb_export")
    
    args = parser.parse_args()
    
    if args.command == "init":
        kb = KnowledgeBase(args.path)
        print(f"Knowledge base initialized at {args.path}")
        kb.close()
        
    elif args.command == "add-entity":
        kb = KnowledgeBase(args.path)
        entity = Entity(id=args.id, type=args.type, name=args.name)
        kb.add_entity(entity)
        print(f"Added entity: {args.id}")
        kb.close()
        
    elif args.command == "add-observation":
        kb = KnowledgeBase(args.path)
        obs = Observation(
            id=None,
            entity_id=args.entity,
            content=args.content,
            observation_type=args.type
        )
        obs_id = kb.add_observation(obs)
        print(f"Added observation: {obs_id}")
        kb.close()
        
    elif args.command == "search":
        kb = KnowledgeBase(args.path)
        results = kb.search(args.query, search_type=args.type)
        print(json.dumps(results, indent=2, default=str))
        kb.close()
        
    elif args.command == "export":
        kb = KnowledgeBase(args.path)
        kb.export_to_markdown(args.output)
        print(f"Exported to {args.output}")
        kb.close()
        
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
