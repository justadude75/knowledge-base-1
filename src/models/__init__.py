"""Core data models for the Knowledge Base."""

from .core import (
    # Type aliases
    EntityId,
    Timestamp,
    Confidence,
    SuccessRate,
    # Enums
    Domain,
    EntityType,
    ExampleType,
    ConceptType,
    ArchitectureType,
    RelationType,
    TagType,
    StepOutcome,
    InsightType,
    Severity,
    LinkType,
    # Supporting models
    Tag,
    Provenance,
    SimilarEntity,
    LanguageBreakdown,
    DetectedPattern,
    Dependency,
    FileTreeNode,
    GitHubMetrics,
    Conditions,
    StepIO,
    StepBranch,
    ProcedureVariation,
    # Base entity
    BaseEntity,
    # Examples
    Example,
    RepositoryExample,
    SnippetExample,
    # Procedures
    ProcedureStep,
    Procedure,
    # Concepts
    Concept,
    # Goals
    Goal,
    # Execution
    ExecutionContext,
    ExecutedStep,
    ExecutionTrace,
    # Relationships
    Relationship,
    # Consolidation
    TraceAggregate,
    FailurePattern,
    KnowledgeLink,
    Insight,
    ConsolidationResult,
    RawTraceBuffer,
)

__all__ = [
    # Type aliases
    "EntityId",
    "Timestamp",
    "Confidence",
    "SuccessRate",
    # Enums
    "Domain",
    "EntityType",
    "ExampleType",
    "ConceptType",
    "ArchitectureType",
    "RelationType",
    "TagType",
    "StepOutcome",
    "InsightType",
    "Severity",
    "LinkType",
    # Supporting models
    "Tag",
    "Provenance",
    "SimilarEntity",
    "LanguageBreakdown",
    "DetectedPattern",
    "Dependency",
    "FileTreeNode",
    "GitHubMetrics",
    "Conditions",
    "StepIO",
    "StepBranch",
    "ProcedureVariation",
    # Base entity
    "BaseEntity",
    # Examples
    "Example",
    "RepositoryExample",
    "SnippetExample",
    # Procedures
    "ProcedureStep",
    "Procedure",
    # Concepts
    "Concept",
    # Goals
    "Goal",
    # Execution
    "ExecutionContext",
    "ExecutedStep",
    "ExecutionTrace",
    # Relationships
    "Relationship",
    # Consolidation
    "TraceAggregate",
    "FailurePattern",
    "KnowledgeLink",
    "Insight",
    "ConsolidationResult",
    "RawTraceBuffer",
]
