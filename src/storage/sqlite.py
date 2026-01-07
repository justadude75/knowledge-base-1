"""
SQLite storage layer for the Knowledge Base.

Provides persistent storage with:
- Entity CRUD operations
- Full-text search (FTS5)
- Tag operations
- Version/history tracking (append-only)
- Consolidation layer tables
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Iterator, Optional

from src.models.core import (
    BaseEntity,
    Concept,
    ConsolidationResult,
    EntityId,
    EntityType,
    Example,
    ExecutionTrace,
    FailurePattern,
    Goal,
    Insight,
    KnowledgeLink,
    Procedure,
    Relationship,
    RepositoryExample,
    SnippetExample,
    TraceAggregate,
)


class SQLiteStorage:
    """SQLite-based storage for knowledge entities."""

    def __init__(self, db_path: str | Path = "data/sqlite/knowledge.db"):
        """Initialize SQLite storage.

        Args:
            db_path: Path to the SQLite database file.
        """
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    @contextmanager
    def _get_connection(self) -> Iterator[sqlite3.Connection]:
        """Get a database connection with row factory."""
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA journal_mode = WAL")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        """Initialize database schema."""
        with self._get_connection() as conn:
            # Core entities table (all entity types stored here)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS entities (
                    id TEXT PRIMARY KEY,
                    type TEXT NOT NULL,
                    domain TEXT NOT NULL,
                    name TEXT NOT NULL,
                    description TEXT,
                    data JSON NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    valid_from TEXT NOT NULL,
                    valid_until TEXT,
                    version INTEGER NOT NULL DEFAULT 1,
                    confidence REAL DEFAULT 1.0,
                    success_rate REAL,
                    is_current INTEGER DEFAULT 1
                )
            """)

            # Entity history (for append-only versioning)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS entity_history (
                    history_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    entity_id TEXT NOT NULL,
                    version INTEGER NOT NULL,
                    data JSON NOT NULL,
                    changed_at TEXT NOT NULL,
                    change_type TEXT NOT NULL,
                    FOREIGN KEY (entity_id) REFERENCES entities(id)
                )
            """)

            # Tags table for efficient tag queries
            conn.execute("""
                CREATE TABLE IF NOT EXISTS tags (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    entity_id TEXT NOT NULL,
                    tag_value TEXT NOT NULL,
                    tag_type TEXT DEFAULT 'manual',
                    confidence REAL,
                    created_at TEXT,
                    FOREIGN KEY (entity_id) REFERENCES entities(id),
                    UNIQUE(entity_id, tag_value)
                )
            """)

            # Relationships table
            conn.execute("""
                CREATE TABLE IF NOT EXISTS relationships (
                    id TEXT PRIMARY KEY,
                    from_id TEXT NOT NULL,
                    to_id TEXT NOT NULL,
                    relation_type TEXT NOT NULL,
                    weight REAL DEFAULT 1.0,
                    properties JSON,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (from_id) REFERENCES entities(id),
                    FOREIGN KEY (to_id) REFERENCES entities(id)
                )
            """)

            # Embedding references
            conn.execute("""
                CREATE TABLE IF NOT EXISTS embedding_refs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    entity_id TEXT NOT NULL,
                    embedding_id TEXT NOT NULL,
                    embedding_type TEXT DEFAULT 'default',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (entity_id) REFERENCES entities(id),
                    UNIQUE(entity_id, embedding_id)
                )
            """)

            # =================================================================
            # CONSOLIDATION LAYER TABLES
            # =================================================================

            # Trace aggregates for deduplication
            conn.execute("""
                CREATE TABLE IF NOT EXISTS trace_aggregates (
                    signature TEXT PRIMARY KEY,
                    procedure_path JSON NOT NULL,
                    outcome TEXT NOT NULL,
                    error_class TEXT,
                    context_dimensions JSON,
                    goal_category TEXT,
                    occurrence_count INTEGER DEFAULT 1,
                    success_count INTEGER DEFAULT 0,
                    failure_count INTEGER DEFAULT 0,
                    first_seen TEXT NOT NULL,
                    last_seen TEXT NOT NULL,
                    avg_duration_ms REAL,
                    avg_quality_score REAL,
                    context_value_histogram JSON,
                    error_message_samples JSON,
                    consolidated_learnings TEXT,
                    resolution_signature TEXT,
                    related_concepts JSON
                )
            """)

            # Failure patterns for resolution tracking
            conn.execute("""
                CREATE TABLE IF NOT EXISTS failure_patterns (
                    pattern_id TEXT PRIMARY KEY,
                    signature TEXT NOT NULL UNIQUE,
                    error_class TEXT NOT NULL,
                    error_subclass TEXT,
                    affected_procedures JSON,
                    affected_contexts JSON,
                    occurrence_count INTEGER DEFAULT 1,
                    last_occurrence TEXT NOT NULL,
                    resolved INTEGER DEFAULT 0,
                    resolution_procedure_id TEXT,
                    resolution_example_id TEXT,
                    resolution_learnings TEXT,
                    resolution_timestamp TEXT,
                    severity TEXT DEFAULT 'medium',
                    blocks_goal INTEGER DEFAULT 0
                )
            """)

            # Knowledge links for cross-entity queries
            conn.execute("""
                CREATE TABLE IF NOT EXISTS knowledge_links (
                    link_id TEXT PRIMARY KEY,
                    concept_id TEXT,
                    procedure_id TEXT,
                    example_id TEXT,
                    aggregate_signature TEXT,
                    link_type TEXT NOT NULL,
                    strength REAL DEFAULT 1.0,
                    combined_success_rate REAL,
                    execution_count INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
            """)

            # Insights generated from aggregated data
            conn.execute("""
                CREATE TABLE IF NOT EXISTS insights (
                    id TEXT PRIMARY KEY,
                    type TEXT NOT NULL,
                    message TEXT NOT NULL,
                    confidence REAL NOT NULL,
                    actionable INTEGER DEFAULT 1,
                    suggested_action TEXT,
                    involved_entities JSON,
                    generated_at TEXT NOT NULL,
                    acted_upon INTEGER DEFAULT 0,
                    action_outcome TEXT
                )
            """)

            # Raw trace buffer (7-day retention)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS raw_trace_buffer (
                    trace_id TEXT PRIMARY KEY,
                    aggregate_signature TEXT NOT NULL,
                    trace_data JSON NOT NULL,
                    stored_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    processed INTEGER DEFAULT 0
                )
            """)

            # =================================================================
            # FULL-TEXT SEARCH
            # =================================================================

            # FTS5 virtual table for full-text search
            # Using external content mode - we manage sync manually
            conn.execute("""
                CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
                    id,
                    name,
                    description
                )
            """)

            # Triggers to keep FTS in sync
            conn.execute("""
                CREATE TRIGGER IF NOT EXISTS entities_ai AFTER INSERT ON entities BEGIN
                    INSERT INTO entities_fts(id, name, description)
                    VALUES (new.id, new.name, new.description);
                END
            """)

            conn.execute("""
                CREATE TRIGGER IF NOT EXISTS entities_ad AFTER DELETE ON entities BEGIN
                    DELETE FROM entities_fts WHERE id = old.id;
                END
            """)

            conn.execute("""
                CREATE TRIGGER IF NOT EXISTS entities_au AFTER UPDATE ON entities BEGIN
                    DELETE FROM entities_fts WHERE id = old.id;
                    INSERT INTO entities_fts(id, name, description)
                    VALUES (new.id, new.name, new.description);
                END
            """)

            # =================================================================
            # INDEXES
            # =================================================================

            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_entities_domain ON entities(domain)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_entities_current ON entities(is_current)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_entities_updated ON entities(updated_at)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_tags_value ON tags(tag_value)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_tags_entity ON tags(entity_id)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_relationships_from ON relationships(from_id)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_relationships_to ON relationships(to_id)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_relationships_type ON relationships(relation_type)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_trace_agg_outcome ON trace_aggregates(outcome)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_trace_agg_error ON trace_aggregates(error_class)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_failure_error ON failure_patterns(error_class)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_failure_resolved ON failure_patterns(resolved)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_links_concept ON knowledge_links(concept_id)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_links_procedure ON knowledge_links(procedure_id)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_buffer_expires ON raw_trace_buffer(expires_at)"
            )

    # =========================================================================
    # ENTITY OPERATIONS
    # =========================================================================

    def _serialize_entity(self, entity: BaseEntity) -> dict[str, Any]:
        """Serialize entity to JSON-compatible dict."""
        return entity.model_dump(mode="json")

    def _deserialize_entity(self, row: sqlite3.Row) -> BaseEntity:
        """Deserialize row to appropriate entity type."""
        data = json.loads(row["data"])
        entity_type = EntityType(row["type"])

        match entity_type:
            case EntityType.EXAMPLE:
                # Check for specific example type
                example_type = data.get("example_type", "repository")
                if example_type == "repository":
                    return RepositoryExample.model_validate(data)
                elif example_type == "snippet":
                    return SnippetExample.model_validate(data)
                return Example.model_validate(data)
            case EntityType.PROCEDURE:
                return Procedure.model_validate(data)
            case EntityType.CONCEPT:
                return Concept.model_validate(data)
            case EntityType.GOAL:
                return Goal.model_validate(data)
            case EntityType.TRACE:
                return ExecutionTrace.model_validate(data)
            case _:
                return BaseEntity.model_validate(data)

    def create_entity(self, entity: BaseEntity) -> EntityId:
        """Create a new entity.

        Args:
            entity: Entity to create.

        Returns:
            The entity ID.

        Raises:
            ValueError: If entity with ID already exists.
        """
        with self._get_connection() as conn:
            # Check if exists
            existing = conn.execute(
                "SELECT id FROM entities WHERE id = ?", (entity.id,)
            ).fetchone()
            if existing:
                raise ValueError(f"Entity with ID {entity.id} already exists")

            now = datetime.now().isoformat()
            data = self._serialize_entity(entity)

            conn.execute(
                """
                INSERT INTO entities (
                    id, type, domain, name, description, data,
                    created_at, updated_at, valid_from, valid_until,
                    version, confidence, success_rate, is_current
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entity.id,
                    entity.type.value,
                    entity.domain,
                    entity.name,
                    entity.description,
                    json.dumps(data),
                    entity.created_at.isoformat() if entity.created_at else now,
                    entity.updated_at.isoformat() if entity.updated_at else now,
                    entity.valid_from.isoformat() if entity.valid_from else now,
                    entity.valid_until.isoformat() if entity.valid_until else None,
                    entity.version,
                    entity.confidence,
                    entity.success_rate,
                    1,
                ),
            )

            # Insert tags
            for tag in entity.tags:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO tags (entity_id, tag_value, tag_type, confidence, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        entity.id,
                        tag.value,
                        tag.type.value,
                        tag.confidence,
                        tag.created_at.isoformat() if tag.created_at else now,
                    ),
                )

            # Record in history
            conn.execute(
                """
                INSERT INTO entity_history (entity_id, version, data, changed_at, change_type)
                VALUES (?, ?, ?, ?, ?)
                """,
                (entity.id, entity.version, json.dumps(data), now, "created"),
            )

            return entity.id

    def get_entity(
        self, entity_id: EntityId, include_history: bool = False
    ) -> Optional[BaseEntity]:
        """Get an entity by ID.

        Args:
            entity_id: Entity ID to retrieve.
            include_history: Whether to include version history in metadata.

        Returns:
            The entity or None if not found.
        """
        with self._get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM entities WHERE id = ? AND is_current = 1",
                (entity_id,),
            ).fetchone()

            if not row:
                return None

            entity = self._deserialize_entity(row)

            if include_history:
                history = conn.execute(
                    """
                    SELECT version, changed_at, change_type
                    FROM entity_history
                    WHERE entity_id = ?
                    ORDER BY version DESC
                    """,
                    (entity_id,),
                ).fetchall()
                entity.metadata["history"] = [
                    {
                        "version": h["version"],
                        "changed_at": h["changed_at"],
                        "change_type": h["change_type"],
                    }
                    for h in history
                ]

            return entity

    def update_entity(self, entity: BaseEntity) -> EntityId:
        """Update an entity (with history tracking).

        Updates in place but preserves history in entity_history table.

        Args:
            entity: Updated entity.

        Returns:
            The entity ID.

        Raises:
            ValueError: If entity doesn't exist.
        """
        with self._get_connection() as conn:
            # Get current version and data
            current = conn.execute(
                "SELECT version, data FROM entities WHERE id = ? AND is_current = 1",
                (entity.id,),
            ).fetchone()

            if not current:
                raise ValueError(f"Entity {entity.id} not found")

            now = datetime.now().isoformat()
            new_version = current["version"] + 1
            entity.version = new_version
            entity.updated_at = datetime.now()
            data = self._serialize_entity(entity)

            # Save current version to history before updating
            conn.execute(
                """
                INSERT INTO entity_history (entity_id, version, data, changed_at, change_type)
                VALUES (?, ?, ?, ?, ?)
                """,
                (entity.id, current["version"], current["data"], now, "superseded"),
            )

            # Update entity in place
            conn.execute(
                """
                UPDATE entities SET
                    name = ?,
                    description = ?,
                    data = ?,
                    updated_at = ?,
                    version = ?,
                    confidence = ?,
                    success_rate = ?
                WHERE id = ? AND is_current = 1
                """,
                (
                    entity.name,
                    entity.description,
                    json.dumps(data),
                    now,
                    new_version,
                    entity.confidence,
                    entity.success_rate,
                    entity.id,
                ),
            )

            # Update tags
            conn.execute("DELETE FROM tags WHERE entity_id = ?", (entity.id,))
            for tag in entity.tags:
                conn.execute(
                    """
                    INSERT INTO tags (entity_id, tag_value, tag_type, confidence, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        entity.id,
                        tag.value,
                        tag.type.value,
                        tag.confidence,
                        tag.created_at.isoformat() if tag.created_at else now,
                    ),
                )

            # Record update in history
            conn.execute(
                """
                INSERT INTO entity_history (entity_id, version, data, changed_at, change_type)
                VALUES (?, ?, ?, ?, ?)
                """,
                (entity.id, new_version, json.dumps(data), now, "updated"),
            )

            return entity.id

    def delete_entity(self, entity_id: EntityId, hard_delete: bool = False) -> bool:
        """Delete an entity.

        Args:
            entity_id: Entity ID to delete.
            hard_delete: If True, permanently delete. Otherwise soft-delete.

        Returns:
            True if deleted, False if not found.
        """
        with self._get_connection() as conn:
            if hard_delete:
                # Delete related data
                conn.execute("DELETE FROM tags WHERE entity_id = ?", (entity_id,))
                conn.execute("DELETE FROM embedding_refs WHERE entity_id = ?", (entity_id,))
                conn.execute(
                    "DELETE FROM relationships WHERE from_id = ? OR to_id = ?",
                    (entity_id, entity_id),
                )
                conn.execute("DELETE FROM entity_history WHERE entity_id = ?", (entity_id,))
                result = conn.execute(
                    "DELETE FROM entities WHERE id = ?", (entity_id,)
                )
            else:
                # Soft delete - mark as not current
                now = datetime.now().isoformat()
                result = conn.execute(
                    "UPDATE entities SET is_current = 0, valid_until = ? WHERE id = ? AND is_current = 1",
                    (now, entity_id),
                )

            return result.rowcount > 0

    def list_entities(
        self,
        entity_type: Optional[EntityType] = None,
        domain: Optional[str] = None,
        tags: Optional[list[str]] = None,
        limit: int = 100,
        offset: int = 0,
        include_superseded: bool = False,
    ) -> list[BaseEntity]:
        """List entities with filtering.

        Args:
            entity_type: Filter by entity type.
            domain: Filter by domain.
            tags: Filter by tags (entities must have ALL tags).
            limit: Maximum results.
            offset: Result offset.
            include_superseded: Include non-current versions.

        Returns:
            List of matching entities.
        """
        with self._get_connection() as conn:
            query = "SELECT * FROM entities WHERE 1=1"
            params: list[Any] = []

            if not include_superseded:
                query += " AND is_current = 1"

            if entity_type:
                query += " AND type = ?"
                params.append(entity_type.value)

            if domain:
                query += " AND domain = ?"
                params.append(domain)

            if tags:
                # Subquery to find entities with all specified tags
                tag_placeholders = ",".join("?" * len(tags))
                query += f"""
                    AND id IN (
                        SELECT entity_id FROM tags
                        WHERE tag_value IN ({tag_placeholders})
                        GROUP BY entity_id
                        HAVING COUNT(DISTINCT tag_value) = ?
                    )
                """
                params.extend(tags)
                params.append(len(tags))

            query += " ORDER BY updated_at DESC LIMIT ? OFFSET ?"
            params.extend([limit, offset])

            rows = conn.execute(query, params).fetchall()
            return [self._deserialize_entity(row) for row in rows]

    # =========================================================================
    # FULL-TEXT SEARCH
    # =========================================================================

    def search(
        self,
        query: str,
        entity_type: Optional[EntityType] = None,
        domain: Optional[str] = None,
        limit: int = 20,
    ) -> list[tuple[BaseEntity, float]]:
        """Full-text search across entities.

        Args:
            query: Search query.
            entity_type: Filter by entity type.
            domain: Filter by domain.
            limit: Maximum results.

        Returns:
            List of (entity, score) tuples.
        """
        with self._get_connection() as conn:
            # Build FTS query
            fts_query = f"""
                SELECT e.*, bm25(entities_fts) as score
                FROM entities_fts
                JOIN entities e ON entities_fts.id = e.id
                WHERE entities_fts MATCH ?
                AND e.is_current = 1
            """
            params: list[Any] = [query]

            if entity_type:
                fts_query += " AND e.type = ?"
                params.append(entity_type.value)

            if domain:
                fts_query += " AND e.domain = ?"
                params.append(domain)

            fts_query += " ORDER BY score LIMIT ?"
            params.append(limit)

            rows = conn.execute(fts_query, params).fetchall()
            return [
                (self._deserialize_entity(row), abs(row["score"])) for row in rows
            ]

    def rebuild_fts_index(self) -> None:
        """Rebuild the FTS index from scratch."""
        with self._get_connection() as conn:
            # Clear existing FTS data
            conn.execute("DELETE FROM entities_fts")
            # Repopulate from entities table
            conn.execute("""
                INSERT INTO entities_fts(id, name, description)
                SELECT id, name, description FROM entities WHERE is_current = 1
            """)

    # =========================================================================
    # TAG OPERATIONS
    # =========================================================================

    def add_tag(
        self,
        entity_id: EntityId,
        tag_value: str,
        tag_type: str = "manual",
        confidence: Optional[float] = None,
    ) -> bool:
        """Add a tag to an entity.

        Args:
            entity_id: Entity to tag.
            tag_value: Tag value.
            tag_type: Tag type (manual, auto, inferred).
            confidence: Confidence score for auto/inferred tags.

        Returns:
            True if tag added, False if already exists.
        """
        with self._get_connection() as conn:
            try:
                now = datetime.now().isoformat()
                conn.execute(
                    """
                    INSERT INTO tags (entity_id, tag_value, tag_type, confidence, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (entity_id, tag_value, tag_type, confidence, now),
                )
                return True
            except sqlite3.IntegrityError:
                return False

    def remove_tag(self, entity_id: EntityId, tag_value: str) -> bool:
        """Remove a tag from an entity.

        Args:
            entity_id: Entity to untag.
            tag_value: Tag value to remove.

        Returns:
            True if removed, False if not found.
        """
        with self._get_connection() as conn:
            result = conn.execute(
                "DELETE FROM tags WHERE entity_id = ? AND tag_value = ?",
                (entity_id, tag_value),
            )
            return result.rowcount > 0

    def get_tags(self, entity_id: EntityId) -> list[dict[str, Any]]:
        """Get all tags for an entity.

        Args:
            entity_id: Entity ID.

        Returns:
            List of tag records.
        """
        with self._get_connection() as conn:
            rows = conn.execute(
                "SELECT * FROM tags WHERE entity_id = ?", (entity_id,)
            ).fetchall()
            return [dict(row) for row in rows]

    def find_by_tag(
        self, tag_value: str, entity_type: Optional[EntityType] = None
    ) -> list[BaseEntity]:
        """Find entities by tag.

        Args:
            tag_value: Tag to search for.
            entity_type: Optional type filter.

        Returns:
            List of matching entities.
        """
        with self._get_connection() as conn:
            query = """
                SELECT e.* FROM entities e
                JOIN tags t ON e.id = t.entity_id
                WHERE t.tag_value = ? AND e.is_current = 1
            """
            params: list[Any] = [tag_value]

            if entity_type:
                query += " AND e.type = ?"
                params.append(entity_type.value)

            rows = conn.execute(query, params).fetchall()
            return [self._deserialize_entity(row) for row in rows]

    # =========================================================================
    # RELATIONSHIP OPERATIONS
    # =========================================================================

    def create_relationship(self, relationship: Relationship) -> str:
        """Create a relationship between entities.

        Args:
            relationship: Relationship to create.

        Returns:
            Relationship ID.
        """
        with self._get_connection() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO relationships
                (id, from_id, to_id, relation_type, weight, properties, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    relationship.id,
                    relationship.from_id,
                    relationship.to_id,
                    relationship.relation_type.value,
                    relationship.weight,
                    json.dumps(relationship.properties),
                    relationship.created_at.isoformat(),
                ),
            )
            return relationship.id

    def get_relationships(
        self,
        entity_id: EntityId,
        direction: str = "both",
        relation_type: Optional[str] = None,
    ) -> list[Relationship]:
        """Get relationships for an entity.

        Args:
            entity_id: Entity ID.
            direction: 'outgoing', 'incoming', or 'both'.
            relation_type: Optional filter by relationship type.

        Returns:
            List of relationships.
        """
        with self._get_connection() as conn:
            if direction == "outgoing":
                query = "SELECT * FROM relationships WHERE from_id = ?"
            elif direction == "incoming":
                query = "SELECT * FROM relationships WHERE to_id = ?"
            else:
                query = "SELECT * FROM relationships WHERE from_id = ? OR to_id = ?"

            params: list[Any] = [entity_id]
            if direction == "both":
                params.append(entity_id)

            if relation_type:
                query += " AND relation_type = ?"
                params.append(relation_type)

            rows = conn.execute(query, params).fetchall()

            from src.models.core import RelationType

            return [
                Relationship(
                    id=row["id"],
                    from_id=row["from_id"],
                    to_id=row["to_id"],
                    relation_type=RelationType(row["relation_type"]),
                    weight=row["weight"],
                    properties=json.loads(row["properties"]) if row["properties"] else {},
                    created_at=datetime.fromisoformat(row["created_at"]),
                )
                for row in rows
            ]

    def update_relationship_weight(
        self, relationship_id: str, weight: float
    ) -> bool:
        """Update the weight of a relationship.

        Args:
            relationship_id: Relationship ID.
            weight: New weight.

        Returns:
            True if updated, False if not found.
        """
        with self._get_connection() as conn:
            result = conn.execute(
                "UPDATE relationships SET weight = ? WHERE id = ?",
                (weight, relationship_id),
            )
            return result.rowcount > 0

    # =========================================================================
    # CONSOLIDATION LAYER OPERATIONS
    # =========================================================================

    def get_or_create_aggregate(
        self, signature: str, initial_data: dict[str, Any]
    ) -> tuple[TraceAggregate, bool]:
        """Get existing aggregate or create new one.

        Args:
            signature: Trace signature.
            initial_data: Data for new aggregate if creating.

        Returns:
            Tuple of (aggregate, was_created).
        """
        with self._get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM trace_aggregates WHERE signature = ?", (signature,)
            ).fetchone()

            if row:
                aggregate = TraceAggregate(
                    signature=row["signature"],
                    procedure_path=json.loads(row["procedure_path"]),
                    outcome=row["outcome"],
                    error_class=row["error_class"],
                    context_dimensions=json.loads(row["context_dimensions"] or "[]"),
                    goal_category=row["goal_category"] or "",
                    occurrence_count=row["occurrence_count"],
                    success_count=row["success_count"],
                    failure_count=row["failure_count"],
                    first_seen=datetime.fromisoformat(row["first_seen"]),
                    last_seen=datetime.fromisoformat(row["last_seen"]),
                    avg_duration_ms=row["avg_duration_ms"],
                    avg_quality_score=row["avg_quality_score"],
                    context_value_histogram=json.loads(
                        row["context_value_histogram"] or "{}"
                    ),
                    error_message_samples=json.loads(
                        row["error_message_samples"] or "[]"
                    ),
                    consolidated_learnings=row["consolidated_learnings"],
                    resolution_signature=row["resolution_signature"],
                    related_concepts=json.loads(row["related_concepts"] or "[]"),
                )
                return aggregate, False

            # Create new
            now = datetime.now()
            outcome = initial_data.get("outcome", "failure")
            conn.execute(
                """
                INSERT INTO trace_aggregates (
                    signature, procedure_path, outcome, error_class,
                    context_dimensions, goal_category,
                    occurrence_count, success_count, failure_count,
                    first_seen, last_seen, avg_duration_ms, avg_quality_score,
                    context_value_histogram, error_message_samples,
                    consolidated_learnings, resolution_signature, related_concepts
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    signature,
                    json.dumps(initial_data.get("procedure_path", [])),
                    outcome,
                    initial_data.get("error_class"),
                    json.dumps(initial_data.get("context_dimensions", [])),
                    initial_data.get("goal_category", ""),
                    1,
                    1 if outcome == "success" else 0,
                    1 if outcome == "failure" else 0,
                    now.isoformat(),
                    now.isoformat(),
                    initial_data.get("duration_ms"),
                    initial_data.get("quality_score"),
                    json.dumps(initial_data.get("context_value_histogram", {})),
                    json.dumps(initial_data.get("error_message_samples", [])),
                    initial_data.get("learnings"),
                    None,
                    json.dumps([]),
                ),
            )

            # Return the newly created aggregate directly (avoid recursive call)
            new_aggregate = TraceAggregate(
                signature=signature,
                procedure_path=initial_data.get("procedure_path", []),
                outcome=outcome,
                error_class=initial_data.get("error_class"),
                context_dimensions=initial_data.get("context_dimensions", []),
                goal_category=initial_data.get("goal_category", ""),
                occurrence_count=1,
                success_count=1 if outcome == "success" else 0,
                failure_count=1 if outcome == "failure" else 0,
                first_seen=now,
                last_seen=now,
                avg_duration_ms=initial_data.get("duration_ms"),
                avg_quality_score=initial_data.get("quality_score"),
                context_value_histogram=initial_data.get("context_value_histogram", {}),
                error_message_samples=initial_data.get("error_message_samples", []),
                consolidated_learnings=initial_data.get("learnings"),
                resolution_signature=None,
                related_concepts=[],
            )
            return new_aggregate, True

    def update_aggregate(self, aggregate: TraceAggregate) -> None:
        """Update a trace aggregate.

        Args:
            aggregate: Aggregate to update.
        """
        with self._get_connection() as conn:
            conn.execute(
                """
                UPDATE trace_aggregates SET
                    occurrence_count = ?,
                    success_count = ?,
                    failure_count = ?,
                    last_seen = ?,
                    avg_duration_ms = ?,
                    avg_quality_score = ?,
                    context_value_histogram = ?,
                    error_message_samples = ?,
                    consolidated_learnings = ?,
                    resolution_signature = ?,
                    related_concepts = ?
                WHERE signature = ?
                """,
                (
                    aggregate.occurrence_count,
                    aggregate.success_count,
                    aggregate.failure_count,
                    aggregate.last_seen.isoformat(),
                    aggregate.avg_duration_ms,
                    aggregate.avg_quality_score,
                    json.dumps(aggregate.context_value_histogram),
                    json.dumps(aggregate.error_message_samples),
                    aggregate.consolidated_learnings,
                    aggregate.resolution_signature,
                    json.dumps(aggregate.related_concepts),
                    aggregate.signature,
                ),
            )

    def get_failure_pattern(self, signature: str) -> Optional[FailurePattern]:
        """Get a failure pattern by signature.

        Args:
            signature: Pattern signature.

        Returns:
            FailurePattern or None.
        """
        with self._get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM failure_patterns WHERE signature = ?", (signature,)
            ).fetchone()

            if not row:
                return None

            return FailurePattern(
                pattern_id=row["pattern_id"],
                signature=row["signature"],
                error_class=row["error_class"],
                error_subclass=row["error_subclass"],
                affected_procedures=json.loads(row["affected_procedures"] or "[]"),
                affected_contexts=json.loads(row["affected_contexts"] or "{}"),
                occurrence_count=row["occurrence_count"],
                last_occurrence=datetime.fromisoformat(row["last_occurrence"]),
                resolved=bool(row["resolved"]),
                resolution_procedure_id=row["resolution_procedure_id"],
                resolution_example_id=row["resolution_example_id"],
                resolution_learnings=row["resolution_learnings"],
                resolution_timestamp=(
                    datetime.fromisoformat(row["resolution_timestamp"])
                    if row["resolution_timestamp"]
                    else None
                ),
                severity=row["severity"],
                blocks_goal=bool(row["blocks_goal"]),
            )

    def upsert_failure_pattern(self, pattern: FailurePattern) -> None:
        """Insert or update a failure pattern.

        Args:
            pattern: FailurePattern to save.
        """
        with self._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO failure_patterns (
                    pattern_id, signature, error_class, error_subclass,
                    affected_procedures, affected_contexts,
                    occurrence_count, last_occurrence,
                    resolved, resolution_procedure_id, resolution_example_id,
                    resolution_learnings, resolution_timestamp,
                    severity, blocks_goal
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(signature) DO UPDATE SET
                    occurrence_count = excluded.occurrence_count,
                    last_occurrence = excluded.last_occurrence,
                    affected_procedures = excluded.affected_procedures,
                    affected_contexts = excluded.affected_contexts,
                    resolved = excluded.resolved,
                    resolution_procedure_id = excluded.resolution_procedure_id,
                    resolution_example_id = excluded.resolution_example_id,
                    resolution_learnings = excluded.resolution_learnings,
                    resolution_timestamp = excluded.resolution_timestamp,
                    severity = excluded.severity,
                    blocks_goal = excluded.blocks_goal
                """,
                (
                    pattern.pattern_id,
                    pattern.signature,
                    pattern.error_class,
                    pattern.error_subclass,
                    json.dumps(pattern.affected_procedures),
                    json.dumps(pattern.affected_contexts),
                    pattern.occurrence_count,
                    pattern.last_occurrence.isoformat(),
                    int(pattern.resolved),
                    pattern.resolution_procedure_id,
                    pattern.resolution_example_id,
                    pattern.resolution_learnings,
                    (
                        pattern.resolution_timestamp.isoformat()
                        if pattern.resolution_timestamp
                        else None
                    ),
                    pattern.severity.value if hasattr(pattern.severity, "value") else pattern.severity,
                    int(pattern.blocks_goal),
                ),
            )

    def create_knowledge_link(self, link: KnowledgeLink) -> None:
        """Create a knowledge link.

        Args:
            link: KnowledgeLink to create.
        """
        with self._get_connection() as conn:
            now = datetime.now().isoformat()
            conn.execute(
                """
                INSERT OR REPLACE INTO knowledge_links (
                    link_id, concept_id, procedure_id, example_id,
                    aggregate_signature, link_type, strength,
                    combined_success_rate, execution_count,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    link.link_id,
                    link.concept_id,
                    link.procedure_id,
                    link.example_id,
                    link.aggregate_signature,
                    link.link_type.value,
                    link.strength,
                    link.combined_success_rate,
                    link.execution_count,
                    link.created_at.isoformat() if link.created_at else now,
                    now,
                ),
            )

    def get_knowledge_links(
        self,
        concept_id: Optional[EntityId] = None,
        procedure_id: Optional[EntityId] = None,
    ) -> list[KnowledgeLink]:
        """Get knowledge links.

        Args:
            concept_id: Filter by concept.
            procedure_id: Filter by procedure.

        Returns:
            List of KnowledgeLinks.
        """
        with self._get_connection() as conn:
            query = "SELECT * FROM knowledge_links WHERE 1=1"
            params: list[Any] = []

            if concept_id:
                query += " AND concept_id = ?"
                params.append(concept_id)

            if procedure_id:
                query += " AND procedure_id = ?"
                params.append(procedure_id)

            rows = conn.execute(query, params).fetchall()

            from src.models.core import LinkType

            return [
                KnowledgeLink(
                    link_id=row["link_id"],
                    concept_id=row["concept_id"],
                    procedure_id=row["procedure_id"],
                    example_id=row["example_id"],
                    aggregate_signature=row["aggregate_signature"],
                    link_type=LinkType(row["link_type"]),
                    strength=row["strength"],
                    combined_success_rate=row["combined_success_rate"],
                    execution_count=row["execution_count"],
                    created_at=datetime.fromisoformat(row["created_at"]),
                    updated_at=datetime.fromisoformat(row["updated_at"]),
                )
                for row in rows
            ]

    def save_insight(self, insight: Insight) -> None:
        """Save an insight.

        Args:
            insight: Insight to save.
        """
        with self._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO insights (
                    id, type, message, confidence, actionable,
                    suggested_action, involved_entities, generated_at,
                    acted_upon, action_outcome
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    insight.id,
                    insight.type.value,
                    insight.message,
                    insight.confidence,
                    int(insight.actionable),
                    insight.suggested_action,
                    json.dumps(insight.involved_entities),
                    insight.generated_at.isoformat(),
                    int(insight.acted_upon),
                    insight.action_outcome,
                ),
            )

    def get_insights(
        self,
        actionable_only: bool = True,
        limit: int = 20,
    ) -> list[Insight]:
        """Get insights.

        Args:
            actionable_only: Only return actionable insights.
            limit: Maximum results.

        Returns:
            List of Insights.
        """
        with self._get_connection() as conn:
            query = "SELECT * FROM insights WHERE 1=1"
            params: list[Any] = []

            if actionable_only:
                query += " AND actionable = 1 AND acted_upon = 0"

            query += " ORDER BY generated_at DESC LIMIT ?"
            params.append(limit)

            rows = conn.execute(query, params).fetchall()

            from src.models.core import InsightType

            return [
                Insight(
                    id=row["id"],
                    type=InsightType(row["type"]),
                    message=row["message"],
                    confidence=row["confidence"],
                    actionable=bool(row["actionable"]),
                    suggested_action=row["suggested_action"],
                    involved_entities=json.loads(row["involved_entities"]),
                    generated_at=datetime.fromisoformat(row["generated_at"]),
                    acted_upon=bool(row["acted_upon"]),
                    action_outcome=row["action_outcome"],
                )
                for row in rows
            ]

    def buffer_raw_trace(
        self, trace_id: EntityId, signature: str, trace: ExecutionTrace
    ) -> None:
        """Buffer a raw trace for temporary storage.

        Args:
            trace_id: Trace ID.
            signature: Aggregate signature.
            trace: ExecutionTrace data.
        """
        from datetime import timedelta

        with self._get_connection() as conn:
            now = datetime.now()
            expires = now + timedelta(days=7)
            conn.execute(
                """
                INSERT INTO raw_trace_buffer (
                    trace_id, aggregate_signature, trace_data,
                    stored_at, expires_at, processed
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    trace_id,
                    signature,
                    json.dumps(trace.model_dump(mode="json")),
                    now.isoformat(),
                    expires.isoformat(),
                    0,
                ),
            )

    def cleanup_expired_traces(self) -> int:
        """Remove expired traces from buffer.

        Returns:
            Number of traces removed.
        """
        with self._get_connection() as conn:
            now = datetime.now().isoformat()
            result = conn.execute(
                "DELETE FROM raw_trace_buffer WHERE expires_at < ?", (now,)
            )
            return result.rowcount

    # =========================================================================
    # STATISTICS
    # =========================================================================

    def get_stats(self) -> dict[str, Any]:
        """Get database statistics.

        Returns:
            Dictionary of statistics.
        """
        with self._get_connection() as conn:
            stats: dict[str, Any] = {}

            # Entity counts by type
            rows = conn.execute("""
                SELECT type, COUNT(*) as count
                FROM entities
                WHERE is_current = 1
                GROUP BY type
            """).fetchall()
            stats["entities_by_type"] = {row["type"]: row["count"] for row in rows}

            # Entity counts by domain
            rows = conn.execute("""
                SELECT domain, COUNT(*) as count
                FROM entities
                WHERE is_current = 1
                GROUP BY domain
            """).fetchall()
            stats["entities_by_domain"] = {row["domain"]: row["count"] for row in rows}

            # Total entities
            stats["total_entities"] = conn.execute(
                "SELECT COUNT(*) FROM entities WHERE is_current = 1"
            ).fetchone()[0]

            # Total relationships
            stats["total_relationships"] = conn.execute(
                "SELECT COUNT(*) FROM relationships"
            ).fetchone()[0]

            # Total tags
            stats["total_tags"] = conn.execute(
                "SELECT COUNT(*) FROM tags"
            ).fetchone()[0]

            # Consolidation stats
            stats["trace_aggregates"] = conn.execute(
                "SELECT COUNT(*) FROM trace_aggregates"
            ).fetchone()[0]

            stats["failure_patterns"] = conn.execute(
                "SELECT COUNT(*) FROM failure_patterns"
            ).fetchone()[0]

            stats["unresolved_failures"] = conn.execute(
                "SELECT COUNT(*) FROM failure_patterns WHERE resolved = 0"
            ).fetchone()[0]

            stats["knowledge_links"] = conn.execute(
                "SELECT COUNT(*) FROM knowledge_links"
            ).fetchone()[0]

            stats["pending_insights"] = conn.execute(
                "SELECT COUNT(*) FROM insights WHERE acted_upon = 0"
            ).fetchone()[0]

            stats["buffered_traces"] = conn.execute(
                "SELECT COUNT(*) FROM raw_trace_buffer"
            ).fetchone()[0]

            return stats
