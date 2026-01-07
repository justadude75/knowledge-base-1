"""
Core data models for the Knowledge Base.

These Pydantic models define the fundamental data structures used across all
knowledge domains. Domain-specific models extend these base types.
"""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, computed_field


# =============================================================================
# TYPE ALIASES
# =============================================================================

EntityId = str
"""Unique identifier format: type:domain:name or type:source:owner/repo"""

Timestamp = datetime
"""ISO 8601 timestamp"""

Confidence = float
"""Confidence score 0-1"""

SuccessRate = float
"""Success rate 0-1, calculated from execution traces"""


# =============================================================================
# ENUMS
# =============================================================================


class Domain(str, Enum):
    """Knowledge domain identifier."""

    SOFTWARE_DEV = "software-dev"
    RESEARCH = "research"
    DATA_ANALYSIS = "data-analysis"
    DEVOPS = "devops"
    DOCUMENTATION = "documentation"
    TESTING = "testing"


class EntityType(str, Enum):
    """Entity type discriminator."""

    EXAMPLE = "example"
    PROCEDURE = "procedure"
    CONCEPT = "concept"
    GOAL = "goal"
    TRACE = "trace"


class ExampleType(str, Enum):
    """Example subtype."""

    REPOSITORY = "repository"
    SNIPPET = "snippet"
    PROJECT = "project"
    TUTORIAL = "tutorial"
    REFERENCE = "reference"


class ConceptType(str, Enum):
    """Concept subtype."""

    CONCEPT = "concept"
    CATEGORY = "category"
    TERM = "term"
    PRINCIPLE = "principle"
    PATTERN = "pattern"


class ArchitectureType(str, Enum):
    """Architecture type classification."""

    MONOLITH = "monolith"
    MICROSERVICES = "microservices"
    SERVERLESS = "serverless"
    MVC = "mvc"
    MVVM = "mvvm"
    LAYERED = "layered"
    HEXAGONAL = "hexagonal"
    EVENT_DRIVEN = "event-driven"
    CQRS = "cqrs"
    PLUGIN_BASED = "plugin-based"
    UNKNOWN = "unknown"


class RelationType(str, Enum):
    """Types of relationships between entities."""

    # Example relationships
    SIMILAR_TO = "similar_to"
    DEMONSTRATES = "demonstrates"
    ILLUSTRATES = "illustrates"
    ACHIEVES = "achieves"
    USES_PATTERN = "uses_pattern"
    DEPENDS_ON = "depends_on"

    # Procedure relationships
    ENABLES = "enables"
    REQUIRES = "requires"
    ALTERNATIVE_TO = "alternative_to"
    ACHIEVES_GOAL = "achieves_goal"
    REQUIRES_CONCEPT = "requires_concept"
    DEMONSTRATED_BY = "demonstrated_by"

    # Concept relationships
    IS_A = "is_a"
    PART_OF = "part_of"
    RELATED_TO = "related_to"

    # Goal relationships
    SUBGOAL_OF = "subgoal_of"
    REACHED_VIA = "reached_via"
    BLOCKED_BY = "blocked_by"


class TagType(str, Enum):
    """Tag type annotation."""

    MANUAL = "manual"
    AUTO = "auto"
    INFERRED = "inferred"


class StepOutcome(str, Enum):
    """Outcome of an executed step."""

    SUCCESS = "success"
    FAILURE = "failure"
    SKIPPED = "skipped"
    MODIFIED = "modified"


class InsightType(str, Enum):
    """Types of insights generated from aggregated data."""

    PROCEDURE_DEPENDENCY = "procedure_dependency"
    CONTEXT_SENSITIVITY = "context_sensitivity"
    RESOLUTION_PATTERN = "resolution_pattern"
    SUCCESS_CORRELATION = "success_correlation"
    KNOWLEDGE_GAP = "knowledge_gap"


class Severity(str, Enum):
    """Severity levels for failure patterns."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class LinkType(str, Enum):
    """Types of knowledge links."""

    CONCEPT_PROCEDURE = "concept_procedure"
    PROCEDURE_TRACE = "procedure_trace"
    EXAMPLE_TRACE = "example_trace"
    CONCEPT_EXAMPLE = "concept_example"
    PROCEDURE_EXAMPLE = "procedure_example"


# =============================================================================
# SUPPORTING MODELS
# =============================================================================


class Tag(BaseModel):
    """Tag with optional type annotation."""

    value: str
    type: TagType = TagType.MANUAL
    confidence: Optional[Confidence] = None
    created_at: Optional[Timestamp] = None


class Provenance(BaseModel):
    """Tracks where knowledge came from."""

    type: Literal["github", "manual", "inferred", "execution", "import"]
    source_id: str
    extracted_at: Timestamp
    extractor_version: Optional[str] = None
    url: Optional[str] = None
    attribution: Optional[str] = None


class SimilarEntity(BaseModel):
    """Similar entity reference with score."""

    entity_id: EntityId
    similarity_score: float
    similarity_type: Literal["embedding", "tag", "pattern", "structure"]


class LanguageBreakdown(BaseModel):
    """Language breakdown for a repository."""

    language: str
    percentage: float
    bytes: int


class DetectedPattern(BaseModel):
    """Detected pattern in code."""

    name: str
    category: Literal[
        "architectural", "design", "structural", "behavioral", "creational"
    ]
    confidence: Confidence
    locations: list[str] = Field(default_factory=list)
    evidence: Optional[str] = None


class Dependency(BaseModel):
    """Package dependency."""

    name: str
    version: Optional[str] = None
    type: Literal["runtime", "dev", "peer", "optional"] = "runtime"
    ecosystem: str = "npm"


class FileTreeNode(BaseModel):
    """File tree node."""

    name: str
    type: Literal["file", "directory"]
    path: str
    children: Optional[list[FileTreeNode]] = None
    language: Optional[str] = None
    size: Optional[int] = None
    significance: Optional[Literal["high", "medium", "low"]] = None


class GitHubMetrics(BaseModel):
    """GitHub-specific metrics."""

    stars: int = 0
    forks: int = 0
    watchers: int = 0
    open_issues: int = 0
    last_commit: Optional[Timestamp] = None
    created_at: Optional[Timestamp] = None
    license: Optional[str] = None
    topics: list[str] = Field(default_factory=list)


class Conditions(BaseModel):
    """Pre/post conditions for procedures."""

    required: list[str] = Field(default_factory=list)
    optional: list[str] = Field(default_factory=list)


class StepIO(BaseModel):
    """Input/output specification for a step."""

    name: str
    type: str
    description: Optional[str] = None
    required: bool = True


class StepBranch(BaseModel):
    """Conditional branch from a decision step."""

    condition: str
    next_step_id: str
    description: Optional[str] = None


class ProcedureVariation(BaseModel):
    """Variation of a procedure."""

    id: str
    condition: str
    modifications: list[str] = Field(default_factory=list)
    affected_steps: list[str] = Field(default_factory=list)


# =============================================================================
# BASE ENTITY
# =============================================================================


class BaseEntity(BaseModel):
    """Base entity that all knowledge types extend."""

    id: EntityId
    type: EntityType
    domain: str
    name: str
    description: Optional[str] = None
    tags: list[Tag] = Field(default_factory=list)
    embedding_ids: list[str] = Field(default_factory=list)
    created_at: Timestamp = Field(default_factory=datetime.now)
    updated_at: Timestamp = Field(default_factory=datetime.now)
    valid_from: Timestamp = Field(default_factory=datetime.now)
    valid_until: Optional[Timestamp] = None
    version: int = 1
    source: Optional[Provenance] = None
    confidence: Confidence = 1.0
    success_rate: Optional[SuccessRate] = None
    metadata: dict[str, Any] = Field(default_factory=dict)

    @computed_field
    @property
    def is_current(self) -> bool:
        """Whether this entity is the current version (not superseded)."""
        return self.valid_until is None

    def model_post_init(self, __context: Any) -> None:
        """Ensure updated_at is set on creation."""
        if self.updated_at is None:
            self.updated_at = self.created_at


# =============================================================================
# EXAMPLES
# =============================================================================


class Example(BaseEntity):
    """Example knowledge - concrete implementations, repos, snippets."""

    type: Literal[EntityType.EXAMPLE] = EntityType.EXAMPLE
    example_type: ExampleType = ExampleType.REPOSITORY
    source_url: Optional[str] = None
    similar_examples: list[SimilarEntity] = Field(default_factory=list)
    demonstrates_procedures: list[EntityId] = Field(default_factory=list)
    illustrates_concepts: list[EntityId] = Field(default_factory=list)
    achieves_goals: list[EntityId] = Field(default_factory=list)


class RepositoryExample(Example):
    """Repository-specific example attributes."""

    example_type: Literal[ExampleType.REPOSITORY] = ExampleType.REPOSITORY
    languages: list[LanguageBreakdown] = Field(default_factory=list)
    framework: Optional[str] = None
    architecture_type: Optional[ArchitectureType] = None
    patterns_detected: list[DetectedPattern] = Field(default_factory=list)
    dependencies: list[Dependency] = Field(default_factory=list)
    build_system: Optional[str] = None
    test_framework: Optional[str] = None
    readme_summary: Optional[str] = None
    file_tree: list[FileTreeNode] = Field(default_factory=list)
    github_metrics: Optional[GitHubMetrics] = None


class SnippetExample(Example):
    """Code snippet example."""

    example_type: Literal[ExampleType.SNIPPET] = ExampleType.SNIPPET
    code: str = ""
    language: str = ""
    demonstrates: str = ""
    context: Optional[str] = None
    line_count: int = 0


# =============================================================================
# PROCEDURES
# =============================================================================


class ProcedureStep(BaseModel):
    """Single step in a procedure."""

    id: str
    sequence: int
    action: str
    description: str
    inputs: list[StepIO] = Field(default_factory=list)
    outputs: list[StepIO] = Field(default_factory=list)
    is_decision_point: bool = False
    branches: list[StepBranch] = Field(default_factory=list)
    substeps: list[ProcedureStep] = Field(default_factory=list)
    suggested_tools: list[str] = Field(default_factory=list)
    estimated_duration: Optional[str] = None


class Procedure(BaseEntity):
    """Procedural knowledge - how to accomplish tasks."""

    type: Literal[EntityType.PROCEDURE] = EntityType.PROCEDURE
    preconditions: Optional[Conditions] = None
    postconditions: Optional[Conditions] = None
    steps: list[ProcedureStep] = Field(default_factory=list)
    variations: list[ProcedureVariation] = Field(default_factory=list)
    success_criteria: list[str] = Field(default_factory=list)
    demonstrated_by: list[EntityId] = Field(default_factory=list)
    enables: list[EntityId] = Field(default_factory=list)
    requires: list[EntityId] = Field(default_factory=list)
    alternatives: list[EntityId] = Field(default_factory=list)
    achieves_goals: list[EntityId] = Field(default_factory=list)
    execution_count: int = 0
    avg_duration_ms: Optional[float] = None
    trigger_patterns: list[str] = Field(default_factory=list)


# =============================================================================
# CONCEPTS (ONTOLOGY)
# =============================================================================


class Concept(BaseEntity):
    """Conceptual knowledge - domain models, terminology."""

    type: Literal[EntityType.CONCEPT] = EntityType.CONCEPT
    concept_type: ConceptType = ConceptType.CONCEPT
    definition: str = ""
    parent_id: Optional[EntityId] = None
    children_ids: list[EntityId] = Field(default_factory=list)
    related_ids: list[EntityId] = Field(default_factory=list)
    illustrated_by: list[EntityId] = Field(default_factory=list)
    related_procedures: list[EntityId] = Field(default_factory=list)
    aliases: list[str] = Field(default_factory=list)
    level: int = 0


# =============================================================================
# GOALS
# =============================================================================


class Goal(BaseEntity):
    """Goal - something to achieve, target of pathfinding."""

    type: Literal[EntityType.GOAL] = EntityType.GOAL
    success_state: str = ""
    subgoals: list[EntityId] = Field(default_factory=list)
    parent_goal: Optional[EntityId] = None
    achieved_by: list[EntityId] = Field(default_factory=list)
    demonstrated_by: list[EntityId] = Field(default_factory=list)
    prerequisites: list[str] = Field(default_factory=list)
    common_blockers: list[str] = Field(default_factory=list)
    estimated_effort: Optional[str] = None


# =============================================================================
# EXECUTION TRACES
# =============================================================================


class ExecutionContext(BaseModel):
    """Context during execution."""

    languages: list[str] = Field(default_factory=list)
    frameworks: list[str] = Field(default_factory=list)
    environment: Optional[Literal["development", "staging", "production", "test"]] = (
        None
    )
    constraints: list[str] = Field(default_factory=list)
    additional: dict[str, Any] = Field(default_factory=dict)


class ExecutedStep(BaseModel):
    """A step that was actually executed."""

    procedure_step_id: Optional[str] = None
    action: str
    outcome: StepOutcome
    duration_ms: Optional[float] = None
    notes: Optional[str] = None


class ExecutionTrace(BaseEntity):
    """Record of an execution attempt."""

    type: Literal[EntityType.TRACE] = EntityType.TRACE
    goal_id: Optional[EntityId] = None
    goal_description: str = ""
    procedures_used: list[EntityId] = Field(default_factory=list)
    examples_used: list[EntityId] = Field(default_factory=list)
    started_at: Timestamp = Field(default_factory=datetime.now)
    completed_at: Optional[Timestamp] = None
    duration_ms: Optional[float] = None
    success: bool = False
    quality_score: Optional[float] = None
    context: ExecutionContext = Field(default_factory=ExecutionContext)
    steps_taken: list[ExecutedStep] = Field(default_factory=list)
    learnings: Optional[str] = None
    failure_reasons: list[str] = Field(default_factory=list)
    recorded_by: Optional[str] = None


# =============================================================================
# RELATIONSHIPS
# =============================================================================


class Relationship(BaseModel):
    """Relationship between entities (for graph storage)."""

    id: str
    from_id: EntityId
    to_id: EntityId
    relation_type: RelationType
    weight: float = 1.0
    properties: dict[str, Any] = Field(default_factory=dict)
    created_at: Timestamp = Field(default_factory=datetime.now)


# =============================================================================
# CONSOLIDATION LAYER
# =============================================================================


class TraceAggregate(BaseModel):
    """
    Trace Aggregate - consolidated execution patterns for deduplication.
    Multiple raw traces with the same signature merge into one aggregate.
    """

    signature: str
    procedure_path: list[EntityId] = Field(default_factory=list)
    outcome: Literal["success", "failure"]
    error_class: Optional[str] = None
    context_dimensions: list[str] = Field(default_factory=list)
    goal_category: str = ""

    # Counts
    occurrence_count: int = 1
    success_count: int = 0
    failure_count: int = 0

    # Temporal
    first_seen: Timestamp = Field(default_factory=datetime.now)
    last_seen: Timestamp = Field(default_factory=datetime.now)

    # Metrics
    avg_duration_ms: Optional[float] = None
    avg_quality_score: Optional[float] = None

    # Variation tracking
    context_value_histogram: dict[str, dict[str, int]] = Field(default_factory=dict)
    error_message_samples: list[str] = Field(default_factory=list)

    # Learnings
    consolidated_learnings: Optional[str] = None

    # Links
    resolution_signature: Optional[str] = None
    related_concepts: list[EntityId] = Field(default_factory=list)


class FailurePattern(BaseModel):
    """
    Failure Pattern - dedicated tracking for failure patterns with resolution links.
    Enables "what fixes what" analysis.
    """

    pattern_id: str
    signature: str

    # Classification
    error_class: str
    error_subclass: Optional[str] = None
    affected_procedures: list[EntityId] = Field(default_factory=list)
    affected_contexts: dict[str, list[str]] = Field(default_factory=dict)

    # Statistics
    occurrence_count: int = 1
    last_occurrence: Timestamp = Field(default_factory=datetime.now)

    # Resolution
    resolved: bool = False
    resolution_procedure_id: Optional[EntityId] = None
    resolution_example_id: Optional[EntityId] = None
    resolution_learnings: Optional[str] = None
    resolution_timestamp: Optional[Timestamp] = None

    # Severity
    severity: Severity = Severity.MEDIUM
    blocks_goal: bool = False


class KnowledgeLink(BaseModel):
    """
    Knowledge Link - denormalized index linking concepts → procedures → trace aggregates.
    Enables efficient cross-entity queries.
    """

    link_id: str

    # Entity references
    concept_id: Optional[EntityId] = None
    procedure_id: Optional[EntityId] = None
    example_id: Optional[EntityId] = None
    aggregate_signature: Optional[str] = None

    # Link metadata
    link_type: LinkType
    strength: float = 1.0

    # Derived metrics
    combined_success_rate: Optional[float] = None
    execution_count: int = 0

    # Temporal
    created_at: Timestamp = Field(default_factory=datetime.now)
    updated_at: Timestamp = Field(default_factory=datetime.now)


class Insight(BaseModel):
    """Insight - actionable pattern detected from aggregated data."""

    id: str
    type: InsightType
    message: str
    confidence: Confidence
    actionable: bool = True
    suggested_action: Optional[str] = None
    involved_entities: list[EntityId] = Field(default_factory=list)
    generated_at: Timestamp = Field(default_factory=datetime.now)
    acted_upon: bool = False
    action_outcome: Optional[str] = None


class ConsolidationResult(BaseModel):
    """Result of consolidation when a trace is ingested."""

    action: Literal["created", "merged"]
    aggregate_id: str
    occurrence_count: int
    failure_pattern_updated: bool = False
    resolution_linked: bool = False
    insights_generated: list[Insight] = Field(default_factory=list)


class RawTraceBuffer(BaseModel):
    """
    Raw Trace Buffer Entry - temporary storage before archival.
    Raw traces are kept for 7 days for debugging, then archived.
    """

    trace_id: EntityId
    aggregate_signature: str
    trace_data: ExecutionTrace
    stored_at: Timestamp = Field(default_factory=datetime.now)
    expires_at: Timestamp
    processed: bool = False
