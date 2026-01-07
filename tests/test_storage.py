"""
Tests for SQLite storage layer.

Tests cover:
- Entity CRUD operations
- Full-text search (FTS5)
- Tag operations
- Version/history tracking (append-only)
- Consolidation layer tables
"""

from __future__ import annotations

import tempfile
from datetime import datetime
from pathlib import Path

import pytest

import sys
sys.path.insert(0, str(Path(__file__).parent.parent))

from src.models import (
    Concept,
    ConceptType,
    EntityType,
    Example,
    ExampleType,
    Goal,
    Procedure,
    ProcedureStep,
    Relationship,
    RelationType,
    Tag,
    TagType,
    TraceAggregate,
    FailurePattern,
    KnowledgeLink,
    LinkType,
    Insight,
    InsightType,
    ExecutionTrace,
    Severity,
)
from src.storage import SQLiteStorage


@pytest.fixture
def storage() -> SQLiteStorage:
    """Create a temporary storage instance for testing."""
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "test.db"
        yield SQLiteStorage(db_path)


@pytest.fixture
def sample_example() -> Example:
    """Create a sample example entity."""
    return Example(
        id="example:software-dev:test-repo",
        domain="software-dev",
        name="Test Repository",
        description="A test repository for unit testing",
        tags=[
            Tag(value="python", type=TagType.MANUAL),
            Tag(value="testing", type=TagType.AUTO, confidence=0.9),
        ],
        example_type=ExampleType.REPOSITORY,
        source_url="https://github.com/test/repo",
    )


@pytest.fixture
def sample_procedure() -> Procedure:
    """Create a sample procedure entity."""
    return Procedure(
        id="procedure:software-dev:test-procedure",
        domain="software-dev",
        name="Test Procedure",
        description="A procedure for testing",
        tags=[Tag(value="testing", type=TagType.MANUAL)],
        steps=[
            ProcedureStep(
                id="step-1",
                sequence=1,
                action="Setup",
                description="Set up the test environment",
            ),
            ProcedureStep(
                id="step-2",
                sequence=2,
                action="Execute",
                description="Run the tests",
            ),
            ProcedureStep(
                id="step-3",
                sequence=3,
                action="Cleanup",
                description="Clean up after tests",
            ),
        ],
        success_criteria=["All tests pass", "No resource leaks"],
    )


@pytest.fixture
def sample_concept() -> Concept:
    """Create a sample concept entity."""
    return Concept(
        id="concept:software-dev:unit-testing",
        domain="software-dev",
        name="Unit Testing",
        description="Testing individual units of code",
        definition="Unit testing is a software testing method where individual units of source code are tested in isolation.",
        concept_type=ConceptType.CONCEPT,
        tags=[Tag(value="testing", type=TagType.MANUAL)],
    )


@pytest.fixture
def sample_goal() -> Goal:
    """Create a sample goal entity."""
    return Goal(
        id="goal:software-dev:test-coverage",
        domain="software-dev",
        name="Achieve 80% Test Coverage",
        description="Reach 80% code coverage with tests",
        success_state="Code coverage is at least 80%",
        prerequisites=["Test framework installed", "Code written"],
    )


class TestEntityCRUD:
    """Test entity CRUD operations."""

    def test_create_entity(self, storage: SQLiteStorage, sample_example: Example) -> None:
        """Test creating an entity."""
        entity_id = storage.create_entity(sample_example)
        assert entity_id == sample_example.id

    def test_create_duplicate_entity_fails(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test that creating a duplicate entity raises an error."""
        storage.create_entity(sample_example)
        with pytest.raises(ValueError, match="already exists"):
            storage.create_entity(sample_example)

    def test_get_entity(self, storage: SQLiteStorage, sample_example: Example) -> None:
        """Test retrieving an entity."""
        storage.create_entity(sample_example)
        entity = storage.get_entity(sample_example.id)

        assert entity is not None
        assert entity.id == sample_example.id
        assert entity.name == sample_example.name
        assert entity.domain == sample_example.domain
        assert entity.description == sample_example.description

    def test_get_nonexistent_entity(self, storage: SQLiteStorage) -> None:
        """Test retrieving a non-existent entity returns None."""
        entity = storage.get_entity("nonexistent:id:here")
        assert entity is None

    def test_get_entity_with_history(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test retrieving an entity with history."""
        storage.create_entity(sample_example)
        entity = storage.get_entity(sample_example.id, include_history=True)

        assert entity is not None
        assert "history" in entity.metadata
        assert len(entity.metadata["history"]) == 1
        assert entity.metadata["history"][0]["change_type"] == "created"

    def test_update_entity(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test updating an entity (append-only versioning)."""
        storage.create_entity(sample_example)

        # Modify the entity
        sample_example.description = "Updated description"
        storage.update_entity(sample_example)

        # Retrieve and verify
        entity = storage.get_entity(sample_example.id)
        assert entity is not None
        assert entity.description == "Updated description"
        assert entity.version == 2

    def test_update_preserves_history(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test that updates preserve version history."""
        storage.create_entity(sample_example)
        sample_example.description = "Updated description"
        storage.update_entity(sample_example)

        entity = storage.get_entity(sample_example.id, include_history=True)
        assert entity is not None
        # History entries: updated (v2), created (v1), superseded (v1)
        assert len(entity.metadata["history"]) == 3
        change_types = {h["change_type"] for h in entity.metadata["history"]}
        assert "updated" in change_types
        assert "created" in change_types
        assert "superseded" in change_types

    def test_update_nonexistent_entity_fails(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test that updating a non-existent entity raises an error."""
        with pytest.raises(ValueError, match="not found"):
            storage.update_entity(sample_example)

    def test_soft_delete_entity(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test soft deleting an entity."""
        storage.create_entity(sample_example)
        deleted = storage.delete_entity(sample_example.id, hard_delete=False)

        assert deleted is True
        entity = storage.get_entity(sample_example.id)
        assert entity is None  # Not visible as current

    def test_hard_delete_entity(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test hard deleting an entity."""
        storage.create_entity(sample_example)
        deleted = storage.delete_entity(sample_example.id, hard_delete=True)

        assert deleted is True
        entity = storage.get_entity(sample_example.id)
        assert entity is None

    def test_delete_nonexistent_entity(self, storage: SQLiteStorage) -> None:
        """Test deleting a non-existent entity returns False."""
        deleted = storage.delete_entity("nonexistent:id:here")
        assert deleted is False

    def test_list_entities(self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure) -> None:
        """Test listing entities."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        entities = storage.list_entities()
        assert len(entities) == 2

    def test_list_entities_by_type(
        self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure
    ) -> None:
        """Test filtering entities by type."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        examples = storage.list_entities(entity_type=EntityType.EXAMPLE)
        assert len(examples) == 1
        assert examples[0].id == sample_example.id

    def test_list_entities_by_domain(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test filtering entities by domain."""
        storage.create_entity(sample_example)

        entities = storage.list_entities(domain="software-dev")
        assert len(entities) == 1

        entities = storage.list_entities(domain="nonexistent")
        assert len(entities) == 0

    def test_list_entities_by_tags(
        self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure
    ) -> None:
        """Test filtering entities by tags."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        # Both have "testing" tag
        entities = storage.list_entities(tags=["testing"])
        assert len(entities) == 2

        # Only example has "python" tag
        entities = storage.list_entities(tags=["python"])
        assert len(entities) == 1
        assert entities[0].id == sample_example.id

        # Entities with both tags
        entities = storage.list_entities(tags=["python", "testing"])
        assert len(entities) == 1


class TestFullTextSearch:
    """Test full-text search functionality."""

    def test_search_by_name(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test searching by entity name."""
        storage.create_entity(sample_example)

        results = storage.search("Test Repository")
        assert len(results) == 1
        assert results[0][0].id == sample_example.id

    def test_search_by_description(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test searching by entity description."""
        storage.create_entity(sample_example)

        results = storage.search("unit testing")
        assert len(results) == 1

    def test_search_with_type_filter(
        self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure
    ) -> None:
        """Test searching with entity type filter."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        results = storage.search("test", entity_type=EntityType.EXAMPLE)
        assert len(results) == 1
        assert results[0][0].id == sample_example.id

    def test_search_with_domain_filter(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test searching with domain filter."""
        storage.create_entity(sample_example)

        results = storage.search("test", domain="software-dev")
        assert len(results) == 1

        results = storage.search("test", domain="nonexistent")
        assert len(results) == 0

    def test_search_no_results(self, storage: SQLiteStorage) -> None:
        """Test search with no results."""
        results = storage.search("nonexistent query")
        assert len(results) == 0

    def test_search_results_have_scores(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test that search results include relevance scores."""
        storage.create_entity(sample_example)

        results = storage.search("Test")
        assert len(results) > 0
        entity, score = results[0]
        assert score > 0


class TestTagOperations:
    """Test tag operations."""

    def test_add_tag(self, storage: SQLiteStorage, sample_example: Example) -> None:
        """Test adding a tag to an entity."""
        storage.create_entity(sample_example)
        added = storage.add_tag(sample_example.id, "new-tag", "manual")

        assert added is True
        tags = storage.get_tags(sample_example.id)
        tag_values = [t["tag_value"] for t in tags]
        assert "new-tag" in tag_values

    def test_add_duplicate_tag_fails(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test that adding a duplicate tag returns False."""
        storage.create_entity(sample_example)
        storage.add_tag(sample_example.id, "new-tag")
        added = storage.add_tag(sample_example.id, "new-tag")

        assert added is False

    def test_remove_tag(self, storage: SQLiteStorage, sample_example: Example) -> None:
        """Test removing a tag from an entity."""
        storage.create_entity(sample_example)
        removed = storage.remove_tag(sample_example.id, "python")

        assert removed is True
        tags = storage.get_tags(sample_example.id)
        tag_values = [t["tag_value"] for t in tags]
        assert "python" not in tag_values

    def test_remove_nonexistent_tag(
        self, storage: SQLiteStorage, sample_example: Example
    ) -> None:
        """Test that removing a non-existent tag returns False."""
        storage.create_entity(sample_example)
        removed = storage.remove_tag(sample_example.id, "nonexistent")

        assert removed is False

    def test_get_tags(self, storage: SQLiteStorage, sample_example: Example) -> None:
        """Test getting all tags for an entity."""
        storage.create_entity(sample_example)
        tags = storage.get_tags(sample_example.id)

        assert len(tags) == 2
        tag_values = {t["tag_value"] for t in tags}
        assert "python" in tag_values
        assert "testing" in tag_values

    def test_find_by_tag(
        self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure
    ) -> None:
        """Test finding entities by tag."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        entities = storage.find_by_tag("testing")
        assert len(entities) == 2

        entities = storage.find_by_tag("python")
        assert len(entities) == 1
        assert entities[0].id == sample_example.id

    def test_find_by_tag_with_type_filter(
        self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure
    ) -> None:
        """Test finding entities by tag with type filter."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        entities = storage.find_by_tag("testing", EntityType.PROCEDURE)
        assert len(entities) == 1
        assert entities[0].id == sample_procedure.id


class TestRelationships:
    """Test relationship operations."""

    def test_create_relationship(
        self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure
    ) -> None:
        """Test creating a relationship between entities."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        relationship = Relationship(
            id="rel-1",
            from_id=sample_example.id,
            to_id=sample_procedure.id,
            relation_type=RelationType.DEMONSTRATES,
            weight=0.9,
        )
        rel_id = storage.create_relationship(relationship)

        assert rel_id == "rel-1"

    def test_get_outgoing_relationships(
        self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure
    ) -> None:
        """Test getting outgoing relationships."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        relationship = Relationship(
            id="rel-1",
            from_id=sample_example.id,
            to_id=sample_procedure.id,
            relation_type=RelationType.DEMONSTRATES,
        )
        storage.create_relationship(relationship)

        rels = storage.get_relationships(sample_example.id, direction="outgoing")
        assert len(rels) == 1
        assert rels[0].to_id == sample_procedure.id

    def test_get_incoming_relationships(
        self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure
    ) -> None:
        """Test getting incoming relationships."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        relationship = Relationship(
            id="rel-1",
            from_id=sample_example.id,
            to_id=sample_procedure.id,
            relation_type=RelationType.DEMONSTRATES,
        )
        storage.create_relationship(relationship)

        rels = storage.get_relationships(sample_procedure.id, direction="incoming")
        assert len(rels) == 1
        assert rels[0].from_id == sample_example.id

    def test_update_relationship_weight(
        self, storage: SQLiteStorage, sample_example: Example, sample_procedure: Procedure
    ) -> None:
        """Test updating relationship weight."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)

        relationship = Relationship(
            id="rel-1",
            from_id=sample_example.id,
            to_id=sample_procedure.id,
            relation_type=RelationType.DEMONSTRATES,
            weight=0.5,
        )
        storage.create_relationship(relationship)

        updated = storage.update_relationship_weight("rel-1", 0.9)
        assert updated is True

        rels = storage.get_relationships(sample_example.id)
        assert rels[0].weight == 0.9


class TestConsolidationLayer:
    """Test consolidation layer operations."""

    def test_create_trace_aggregate(self, storage: SQLiteStorage) -> None:
        """Test creating a trace aggregate."""
        aggregate, created = storage.get_or_create_aggregate(
            "sig-123",
            {
                "procedure_path": ["proc-1", "proc-2"],
                "outcome": "success",
                "goal_category": "testing",
            },
        )

        assert created is True
        assert aggregate.signature == "sig-123"
        assert aggregate.outcome == "success"
        assert aggregate.occurrence_count == 1

    def test_get_existing_aggregate(self, storage: SQLiteStorage) -> None:
        """Test getting an existing aggregate."""
        storage.get_or_create_aggregate(
            "sig-123",
            {"procedure_path": [], "outcome": "success"},
        )

        aggregate, created = storage.get_or_create_aggregate(
            "sig-123",
            {"procedure_path": [], "outcome": "failure"},
        )

        assert created is False
        assert aggregate.outcome == "success"  # Original value preserved

    def test_update_aggregate(self, storage: SQLiteStorage) -> None:
        """Test updating a trace aggregate."""
        aggregate, _ = storage.get_or_create_aggregate(
            "sig-123",
            {"procedure_path": [], "outcome": "success"},
        )

        aggregate.occurrence_count = 5
        aggregate.success_count = 4
        aggregate.failure_count = 1
        storage.update_aggregate(aggregate)

        updated, _ = storage.get_or_create_aggregate("sig-123", {})
        assert updated.occurrence_count == 5
        assert updated.success_count == 4

    def test_create_failure_pattern(self, storage: SQLiteStorage) -> None:
        """Test creating a failure pattern."""
        pattern = FailurePattern(
            pattern_id="fp-1",
            signature="fail-sig-1",
            error_class="TypeError",
            error_subclass="NoneType",
            affected_procedures=["proc-1"],
            severity=Severity.HIGH,
        )
        storage.upsert_failure_pattern(pattern)

        retrieved = storage.get_failure_pattern("fail-sig-1")
        assert retrieved is not None
        assert retrieved.error_class == "TypeError"
        assert retrieved.severity == "high"

    def test_update_failure_pattern(self, storage: SQLiteStorage) -> None:
        """Test updating a failure pattern."""
        pattern = FailurePattern(
            pattern_id="fp-1",
            signature="fail-sig-1",
            error_class="TypeError",
            occurrence_count=1,
        )
        storage.upsert_failure_pattern(pattern)

        pattern.occurrence_count = 5
        pattern.resolved = True
        pattern.resolution_learnings = "Fixed by checking for None"
        storage.upsert_failure_pattern(pattern)

        retrieved = storage.get_failure_pattern("fail-sig-1")
        assert retrieved is not None
        assert retrieved.occurrence_count == 5
        assert retrieved.resolved is True

    def test_create_knowledge_link(self, storage: SQLiteStorage) -> None:
        """Test creating a knowledge link."""
        link = KnowledgeLink(
            link_id="link-1",
            concept_id="concept:software-dev:testing",
            procedure_id="procedure:software-dev:test-proc",
            link_type=LinkType.CONCEPT_PROCEDURE,
            strength=0.8,
        )
        storage.create_knowledge_link(link)

        links = storage.get_knowledge_links(concept_id="concept:software-dev:testing")
        assert len(links) == 1
        assert links[0].strength == 0.8

    def test_get_knowledge_links_by_procedure(self, storage: SQLiteStorage) -> None:
        """Test getting knowledge links by procedure."""
        link = KnowledgeLink(
            link_id="link-1",
            procedure_id="proc-1",
            link_type=LinkType.PROCEDURE_TRACE,
        )
        storage.create_knowledge_link(link)

        links = storage.get_knowledge_links(procedure_id="proc-1")
        assert len(links) == 1

    def test_save_and_get_insight(self, storage: SQLiteStorage) -> None:
        """Test saving and retrieving insights."""
        insight = Insight(
            id="insight-1",
            type=InsightType.RESOLUTION_PATTERN,
            message="Pattern X resolves error Y",
            confidence=0.85,
            suggested_action="Apply pattern X when error Y occurs",
            involved_entities=["proc-1", "fail-1"],
        )
        storage.save_insight(insight)

        insights = storage.get_insights()
        assert len(insights) == 1
        assert insights[0].message == "Pattern X resolves error Y"

    def test_buffer_raw_trace(self, storage: SQLiteStorage) -> None:
        """Test buffering a raw trace."""
        trace = ExecutionTrace(
            id="trace:software-dev:test-1",
            domain="software-dev",
            name="Test Trace",
            goal_description="Test goal",
            success=True,
        )
        storage.buffer_raw_trace("trace-1", "sig-1", trace)

        stats = storage.get_stats()
        assert stats["buffered_traces"] == 1

    def test_cleanup_expired_traces(self, storage: SQLiteStorage) -> None:
        """Test cleaning up expired traces."""
        # This will create a trace that expires in 7 days
        trace = ExecutionTrace(
            id="trace:software-dev:test-1",
            domain="software-dev",
            name="Test Trace",
            goal_description="Test goal",
        )
        storage.buffer_raw_trace("trace-1", "sig-1", trace)

        # Cleanup should not remove it yet (expires in 7 days)
        count = storage.cleanup_expired_traces()
        assert count == 0


class TestStatistics:
    """Test statistics functionality."""

    def test_get_stats_empty(self, storage: SQLiteStorage) -> None:
        """Test getting stats on empty database."""
        stats = storage.get_stats()

        assert stats["total_entities"] == 0
        assert stats["total_relationships"] == 0
        assert stats["total_tags"] == 0

    def test_get_stats_with_data(
        self,
        storage: SQLiteStorage,
        sample_example: Example,
        sample_procedure: Procedure,
        sample_concept: Concept,
    ) -> None:
        """Test getting stats with data."""
        storage.create_entity(sample_example)
        storage.create_entity(sample_procedure)
        storage.create_entity(sample_concept)

        stats = storage.get_stats()

        assert stats["total_entities"] == 3
        assert "example" in stats["entities_by_type"]
        assert "procedure" in stats["entities_by_type"]
        assert "concept" in stats["entities_by_type"]
        assert "software-dev" in stats["entities_by_domain"]


class TestEntityTypes:
    """Test all entity types can be stored and retrieved."""

    def test_example_entity(self, storage: SQLiteStorage, sample_example: Example) -> None:
        """Test Example entity."""
        storage.create_entity(sample_example)
        entity = storage.get_entity(sample_example.id)

        assert entity is not None
        assert isinstance(entity, Example)
        assert entity.example_type == ExampleType.REPOSITORY

    def test_procedure_entity(self, storage: SQLiteStorage, sample_procedure: Procedure) -> None:
        """Test Procedure entity."""
        storage.create_entity(sample_procedure)
        entity = storage.get_entity(sample_procedure.id)

        assert entity is not None
        assert isinstance(entity, Procedure)
        assert len(entity.steps) == 3
        assert entity.steps[0].action == "Setup"

    def test_concept_entity(self, storage: SQLiteStorage, sample_concept: Concept) -> None:
        """Test Concept entity."""
        storage.create_entity(sample_concept)
        entity = storage.get_entity(sample_concept.id)

        assert entity is not None
        assert isinstance(entity, Concept)
        assert entity.concept_type == ConceptType.CONCEPT
        assert "isolation" in entity.definition

    def test_goal_entity(self, storage: SQLiteStorage, sample_goal: Goal) -> None:
        """Test Goal entity."""
        storage.create_entity(sample_goal)
        entity = storage.get_entity(sample_goal.id)

        assert entity is not None
        assert isinstance(entity, Goal)
        assert "80%" in entity.success_state
        assert len(entity.prerequisites) == 2
