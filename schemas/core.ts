/**
 * Core Schema Definitions for Knowledge System
 *
 * These types define the fundamental data structures used across all
 * knowledge domains. Domain-specific schemas extend these base types.
 */

// =============================================================================
// PRIMITIVES
// =============================================================================

/** Unique identifier format: type:domain:name or type:source:owner/repo */
export type EntityId = string;

/** ISO 8601 timestamp */
export type Timestamp = string;

/** Confidence score 0-1 */
export type Confidence = number;

/** Success rate 0-1, calculated from execution traces */
export type SuccessRate = number;

/** Knowledge domain identifier */
export type Domain =
  | 'software-dev'
  | 'research'
  | 'data-analysis'
  | 'devops'
  | 'documentation'
  | 'testing'
  | string; // Allow custom domains

/** Tag with optional type annotation */
export interface Tag {
  value: string;
  type: 'manual' | 'auto' | 'inferred';
  confidence?: Confidence;
  created_at?: Timestamp;
}

// =============================================================================
// BASE ENTITY
// =============================================================================

/** Base entity that all knowledge types extend */
export interface BaseEntity {
  /** Unique identifier */
  id: EntityId;

  /** Entity type discriminator */
  type: 'example' | 'procedure' | 'concept' | 'trace' | 'goal';

  /** Knowledge domain */
  domain: Domain;

  /** Human-readable name */
  name: string;

  /** Description/summary */
  description?: string;

  /** Tags for categorization and search */
  tags: Tag[];

  /** References to vector embeddings */
  embedding_ids?: string[];

  /** Creation timestamp */
  created_at: Timestamp;

  /** Last modification timestamp */
  updated_at: Timestamp;

  /** Validity period start (for append-only versioning) */
  valid_from: Timestamp;

  /** Validity period end (null = current) */
  valid_until?: Timestamp;

  /** Version number for this entity */
  version: number;

  /** Source of this knowledge */
  source?: Provenance;

  /** Confidence in this knowledge */
  confidence: Confidence;

  /** Computed success rate from executions */
  success_rate?: SuccessRate;

  /** Arbitrary metadata */
  metadata?: Record<string, unknown>;
}

// =============================================================================
// PROVENANCE
// =============================================================================

/** Tracks where knowledge came from */
export interface Provenance {
  /** Source type */
  type: 'github' | 'manual' | 'inferred' | 'execution' | 'import';

  /** Source identifier (URL, user ID, etc.) */
  source_id: string;

  /** When knowledge was extracted */
  extracted_at: Timestamp;

  /** Version of extractor/analyzer used */
  extractor_version?: string;

  /** Original URL if applicable */
  url?: string;

  /** Attribution */
  attribution?: string;
}

// =============================================================================
// EXAMPLES
// =============================================================================

/** Example knowledge - concrete implementations, repos, snippets */
export interface Example extends BaseEntity {
  type: 'example';

  /** Example subtype */
  example_type: 'repository' | 'snippet' | 'project' | 'tutorial' | 'reference';

  /** Source URL (GitHub, etc.) */
  source_url?: string;

  /** Related examples with similarity scores */
  similar_examples: SimilarEntity[];

  /** Procedures this example demonstrates */
  demonstrates_procedures: EntityId[];

  /** Concepts this example illustrates */
  illustrates_concepts: EntityId[];

  /** Goals this example helps achieve */
  achieves_goals: EntityId[];
}

/** Repository-specific example attributes */
export interface RepositoryExample extends Example {
  example_type: 'repository';

  /** Programming languages detected */
  languages: LanguageBreakdown[];

  /** Primary framework/library */
  framework?: string;

  /** Detected architecture type */
  architecture_type?: ArchitectureType;

  /** Patterns detected in codebase */
  patterns_detected: DetectedPattern[];

  /** Package dependencies */
  dependencies: Dependency[];

  /** Build system used */
  build_system?: string;

  /** Test framework used */
  test_framework?: string;

  /** README summary (LLM-generated) */
  readme_summary?: string;

  /** File tree structure */
  file_tree: FileTreeNode[];

  /** GitHub-specific metrics */
  github_metrics?: GitHubMetrics;
}

/** Code snippet example */
export interface SnippetExample extends Example {
  example_type: 'snippet';

  /** The actual code */
  code: string;

  /** Programming language */
  language: string;

  /** What this snippet demonstrates */
  demonstrates: string;

  /** Context where this snippet applies */
  context?: string;

  /** Line count */
  line_count: number;
}

// =============================================================================
// PROCEDURES
// =============================================================================

/** Procedural knowledge - how to accomplish tasks */
export interface Procedure extends BaseEntity {
  type: 'procedure';

  /** Required state before execution */
  preconditions?: Conditions;

  /** Expected state after execution */
  postconditions?: Conditions;

  /** Ordered steps */
  steps: ProcedureStep[];

  /** Alternative approaches */
  variations?: ProcedureVariation[];

  /** How to verify success */
  success_criteria: string[];

  /** Examples that demonstrate this procedure */
  demonstrated_by: EntityId[];

  /** Other procedures this enables */
  enables: EntityId[];

  /** Procedures this requires first */
  requires: EntityId[];

  /** Alternative procedures for same goal */
  alternatives: EntityId[];

  /** Goals this procedure achieves */
  achieves_goals: EntityId[];

  /** Execution statistics */
  execution_count: number;

  /** Average duration in milliseconds */
  avg_duration_ms?: number;

  /** Trigger patterns that suggest this procedure */
  trigger_patterns?: string[];
}

/** Single step in a procedure */
export interface ProcedureStep {
  /** Step identifier (within procedure) */
  id: string;

  /** Step sequence number */
  sequence: number;

  /** What to do */
  action: string;

  /** Detailed description */
  description: string;

  /** Expected inputs */
  inputs?: StepIO[];

  /** Expected outputs */
  outputs?: StepIO[];

  /** Is this a decision point with branches? */
  is_decision_point: boolean;

  /** Conditional branches from this step */
  branches?: StepBranch[];

  /** Sub-steps if this is a composite step */
  substeps?: ProcedureStep[];

  /** Tools that might be used */
  suggested_tools?: string[];

  /** Estimated duration */
  estimated_duration?: string;
}

/** Input/output specification for a step */
export interface StepIO {
  name: string;
  type: string;
  description?: string;
  required: boolean;
}

/** Conditional branch from a decision step */
export interface StepBranch {
  condition: string;
  next_step_id: string;
  description?: string;
}

/** Variation of a procedure */
export interface ProcedureVariation {
  id: string;
  condition: string;
  modifications: string[];
  affected_steps: string[];
}

/** Pre/post conditions */
export interface Conditions {
  required: string[];
  optional?: string[];
}

// =============================================================================
// CONCEPTS (ONTOLOGY)
// =============================================================================

/** Conceptual knowledge - domain models, terminology */
export interface Concept extends BaseEntity {
  type: 'concept';

  /** Concept subtype */
  concept_type: 'concept' | 'category' | 'term' | 'principle' | 'pattern';

  /** Formal definition */
  definition: string;

  /** Parent concept in hierarchy */
  parent_id?: EntityId;

  /** Child concepts */
  children_ids: EntityId[];

  /** Related concepts (non-hierarchical) */
  related_ids: EntityId[];

  /** Examples that illustrate this concept */
  illustrated_by: EntityId[];

  /** Procedures related to this concept */
  related_procedures: EntityId[];

  /** Synonyms and alternative names */
  aliases: string[];

  /** Hierarchy level (0 = root) */
  level: number;
}

// =============================================================================
// GOALS
// =============================================================================

/** Goal - something to achieve, target of pathfinding */
export interface Goal extends BaseEntity {
  type: 'goal';

  /** What achieving this goal looks like */
  success_state: string;

  /** Sub-goals that compose this goal */
  subgoals: EntityId[];

  /** Parent goal (if this is a subgoal) */
  parent_goal?: EntityId;

  /** Procedures that achieve this goal */
  achieved_by: EntityId[];

  /** Examples that demonstrate achieving this goal */
  demonstrated_by: EntityId[];

  /** Prerequisites before attempting */
  prerequisites: string[];

  /** Common blockers when pursuing this goal */
  common_blockers: string[];

  /** Estimated effort to achieve */
  estimated_effort?: string;
}

// =============================================================================
// EXECUTION TRACES
// =============================================================================

/** Record of an execution attempt */
export interface ExecutionTrace extends BaseEntity {
  type: 'trace';

  /** Goal that was being pursued */
  goal_id?: EntityId;

  /** Goal description if not linked */
  goal_description: string;

  /** Procedures used */
  procedures_used: EntityId[];

  /** Examples referenced */
  examples_used: EntityId[];

  /** When execution started */
  started_at: Timestamp;

  /** When execution completed */
  completed_at?: Timestamp;

  /** Duration in milliseconds */
  duration_ms?: number;

  /** Did it succeed? */
  success: boolean;

  /** Quality score 0-1 */
  quality_score?: number;

  /** Environmental context */
  context: ExecutionContext;

  /** Actual steps taken (may differ from procedure) */
  steps_taken: ExecutedStep[];

  /** What was learned */
  learnings?: string;

  /** If failed, why */
  failure_reasons?: string[];

  /** External system that recorded this */
  recorded_by?: string;
}

/** Context during execution */
export interface ExecutionContext {
  /** Programming language(s) involved */
  languages?: string[];

  /** Framework(s) involved */
  frameworks?: string[];

  /** Environment type */
  environment?: 'development' | 'staging' | 'production' | 'test';

  /** Any constraints or special conditions */
  constraints?: string[];

  /** Arbitrary additional context */
  additional?: Record<string, unknown>;
}

/** A step that was actually executed */
export interface ExecutedStep {
  /** Reference to procedure step if applicable */
  procedure_step_id?: string;

  /** What was done */
  action: string;

  /** Outcome of this step */
  outcome: 'success' | 'failure' | 'skipped' | 'modified';

  /** Time spent on this step */
  duration_ms?: number;

  /** Notes about this step */
  notes?: string;
}

// =============================================================================
// CONSOLIDATION LAYER
// =============================================================================

/**
 * Trace Aggregate - consolidated execution patterns for deduplication.
 * Multiple raw traces with the same signature merge into one aggregate.
 */
export interface TraceAggregate {
  /** Unique signature computed from procedure path + outcome + error class + context keys */
  signature: string;

  /** JSON array of procedure IDs in order */
  procedure_path: EntityId[];

  /** Outcome classification */
  outcome: 'success' | 'failure';

  /** Error category if failure (e.g., "TypeError", "NetworkError") */
  error_class?: string;

  /** Context dimensions that define this pattern (keys only) */
  context_dimensions: string[];

  /** Goal category (normalized first word of goal) */
  goal_category: string;

  // Counts
  /** Total occurrences of this pattern */
  occurrence_count: number;

  /** Number of successful executions */
  success_count: number;

  /** Number of failed executions */
  failure_count: number;

  // Temporal
  /** When this pattern was first seen */
  first_seen: Timestamp;

  /** When this pattern was last seen */
  last_seen: Timestamp;

  // Metrics
  /** Average duration across all executions */
  avg_duration_ms?: number;

  /** Average quality score across all executions */
  avg_quality_score?: number;

  // Variation tracking
  /** Distribution of context values seen (max N buckets) */
  context_value_histogram?: Record<string, Record<string, number>>;

  /** Sample of unique error messages (max 5) */
  error_message_samples?: string[];

  // Learnings
  /** Merged learnings from all traces (periodically consolidated) */
  consolidated_learnings?: string;

  // Links
  /** If this is a failure pattern that was resolved, link to the success signature */
  resolution_signature?: string;

  /** Ontology concept IDs involved in this pattern */
  related_concepts?: EntityId[];
}

/**
 * Failure Pattern - dedicated tracking for failure patterns with resolution links.
 * Enables "what fixes what" analysis.
 */
export interface FailurePattern {
  /** Unique pattern identifier */
  pattern_id: string;

  /** Reference to trace aggregate signature */
  signature: string;

  // Classification
  /** Error class (e.g., "TypeError", "ValidationError") */
  error_class: string;

  /** Error subclass for finer granularity */
  error_subclass?: string;

  /** Procedure IDs where this failure occurs */
  affected_procedures: EntityId[];

  /** Context conditions that trigger this failure */
  affected_contexts: Record<string, string[]>;

  // Statistics
  /** Number of times this failure has occurred */
  occurrence_count: number;

  /** When this failure last occurred */
  last_occurrence: Timestamp;

  // Resolution
  /** Has this failure been resolved? */
  resolved: boolean;

  /** Procedure that fixes this failure */
  resolution_procedure_id?: EntityId;

  /** Example that demonstrates the fix */
  resolution_example_id?: EntityId;

  /** What fixed it (learnings) */
  resolution_learnings?: string;

  /** When the resolution was found */
  resolution_timestamp?: Timestamp;

  // Severity
  /** Severity level */
  severity: 'low' | 'medium' | 'high' | 'critical';

  /** Does this failure completely block the goal? */
  blocks_goal: boolean;
}

/**
 * Knowledge Link - denormalized index linking concepts → procedures → trace aggregates.
 * Enables efficient cross-entity queries.
 */
export interface KnowledgeLink {
  /** Unique link identifier */
  link_id: string;

  // Entity references (at least one must be set)
  /** Ontology concept ID */
  concept_id?: EntityId;

  /** Procedure ID */
  procedure_id?: EntityId;

  /** Example ID */
  example_id?: EntityId;

  /** Trace aggregate signature */
  aggregate_signature?: string;

  // Link metadata
  /** Type of link */
  link_type:
    | 'concept_procedure'
    | 'procedure_trace'
    | 'example_trace'
    | 'concept_example'
    | 'procedure_example';

  /** Link strength/weight (derived from success rates) */
  strength: number;

  // Derived metrics
  /** Weighted success rate across the linked chain */
  combined_success_rate?: number;

  /** Total execution count across the chain */
  execution_count: number;

  // Temporal
  created_at: Timestamp;
  updated_at: Timestamp;
}

/**
 * Insight - actionable pattern detected from aggregated data.
 */
export interface Insight {
  /** Unique insight identifier */
  id: string;

  /** Insight type */
  type:
    | 'procedure_dependency'   // "Procedure X succeeds more when preceded by Y"
    | 'context_sensitivity'    // "Error occurs when context has Z"
    | 'resolution_pattern'     // "Procedure X resolves failure Y"
    | 'success_correlation'    // "Pattern A correlates with success"
    | 'knowledge_gap';         // "Domain D lacks procedures for goal G"

  /** Human-readable insight message */
  message: string;

  /** Confidence in this insight (0-1) */
  confidence: Confidence;

  /** Is this insight actionable? */
  actionable: boolean;

  /** Suggested action to take */
  suggested_action?: string;

  /** Entity IDs involved in this insight */
  involved_entities: EntityId[];

  /** When this insight was generated */
  generated_at: Timestamp;

  /** Has this insight been acted upon? */
  acted_upon: boolean;

  /** Outcome if acted upon */
  action_outcome?: string;
}

/**
 * Result of consolidation when a trace is ingested.
 */
export interface ConsolidationResult {
  /** What action was taken */
  action: 'created' | 'merged';

  /** The aggregate signature */
  aggregate_id: string;

  /** Current occurrence count */
  occurrence_count: number;

  /** Whether a failure pattern was updated */
  failure_pattern_updated: boolean;

  /** Whether a resolution link was created */
  resolution_linked: boolean;

  /** Any insights generated from this trace */
  insights_generated?: Insight[];
}

/**
 * Raw Trace Buffer Entry - temporary storage before archival.
 * Raw traces are kept for 7 days for debugging, then archived.
 */
export interface RawTraceBuffer {
  /** Trace ID */
  trace_id: EntityId;

  /** Reference to the aggregate this belongs to */
  aggregate_signature: string;

  /** Full trace data */
  trace_data: ExecutionTrace;

  /** When this trace was stored */
  stored_at: Timestamp;

  /** When this trace should be archived/deleted */
  expires_at: Timestamp;

  /** Has this trace been processed into aggregate? */
  processed: boolean;
}

// =============================================================================
// RELATIONSHIPS
// =============================================================================

/** Relationship between entities (for graph storage) */
export interface Relationship {
  /** Unique identifier */
  id: string;

  /** Source entity */
  from_id: EntityId;

  /** Target entity */
  to_id: EntityId;

  /** Relationship type */
  relation_type: RelationType;

  /** Relationship weight/strength */
  weight: number;

  /** Additional properties */
  properties?: Record<string, unknown>;

  /** When created */
  created_at: Timestamp;
}

/** Types of relationships between entities */
export type RelationType =
  // Example relationships
  | 'similar_to' // Example <-> Example
  | 'demonstrates' // Example -> Procedure
  | 'illustrates' // Example -> Concept
  | 'achieves' // Example -> Goal
  | 'uses_pattern' // Example -> Concept (pattern)
  | 'depends_on' // Example -> Example (dependency)

  // Procedure relationships
  | 'enables' // Procedure -> Procedure (unlocks)
  | 'requires' // Procedure -> Procedure (prerequisite)
  | 'alternative_to' // Procedure <-> Procedure
  | 'achieves_goal' // Procedure -> Goal
  | 'requires_concept' // Procedure -> Concept
  | 'demonstrated_by' // Procedure -> Example

  // Concept relationships
  | 'is_a' // Concept -> Concept (hierarchy)
  | 'part_of' // Concept -> Concept (composition)
  | 'related_to' // Concept <-> Concept

  // Goal relationships
  | 'subgoal_of' // Goal -> Goal
  | 'reached_via' // Goal -> Procedure
  | 'blocked_by'; // Goal -> Concept (blocker)

/** Similar entity reference with score */
export interface SimilarEntity {
  entity_id: EntityId;
  similarity_score: number;
  similarity_type: 'embedding' | 'tag' | 'pattern' | 'structure';
}

// =============================================================================
// SUPPORTING TYPES
// =============================================================================

/** Language breakdown for a repository */
export interface LanguageBreakdown {
  language: string;
  percentage: number;
  bytes: number;
}

/** Architecture type classification */
export type ArchitectureType =
  | 'monolith'
  | 'microservices'
  | 'serverless'
  | 'mvc'
  | 'mvvm'
  | 'layered'
  | 'hexagonal'
  | 'event-driven'
  | 'cqrs'
  | 'plugin-based'
  | 'unknown';

/** Detected pattern in code */
export interface DetectedPattern {
  /** Pattern name */
  name: string;

  /** Pattern category */
  category: 'architectural' | 'design' | 'structural' | 'behavioral' | 'creational';

  /** Detection confidence */
  confidence: Confidence;

  /** Where pattern was found */
  locations: string[];

  /** Evidence for detection */
  evidence?: string;
}

/** Package dependency */
export interface Dependency {
  name: string;
  version?: string;
  type: 'runtime' | 'dev' | 'peer' | 'optional';
  ecosystem: 'npm' | 'pip' | 'cargo' | 'maven' | 'go' | 'gem' | string;
}

/** File tree node */
export interface FileTreeNode {
  name: string;
  type: 'file' | 'directory';
  path: string;
  children?: FileTreeNode[];
  language?: string;
  size?: number;
  significance?: 'high' | 'medium' | 'low';
}

/** GitHub-specific metrics */
export interface GitHubMetrics {
  stars: number;
  forks: number;
  watchers: number;
  open_issues: number;
  last_commit: Timestamp;
  created_at: Timestamp;
  license?: string;
  topics: string[];
}

// =============================================================================
// QUERY TYPES
// =============================================================================

/** Search query parameters */
export interface SearchQuery {
  /** Natural language query */
  query: string;

  /** Entity types to search */
  types?: BaseEntity['type'][];

  /** Domains to search */
  domains?: Domain[];

  /** Required tags */
  tags?: string[];

  /** Search mode */
  mode: 'semantic' | 'keyword' | 'hybrid';

  /** Maximum results */
  limit: number;

  /** Minimum confidence threshold */
  min_confidence?: Confidence;

  /** Minimum success rate threshold */
  min_success_rate?: SuccessRate;
}

/** Pathfinding query parameters */
export interface PathfindQuery {
  /** Description of current state */
  current_state: string;

  /** Description of goal state */
  goal: string;

  /** Current state entity ID if known */
  current_entity_id?: EntityId;

  /** Goal entity ID if known */
  goal_entity_id?: EntityId;

  /** Constraints on pathfinding */
  constraints?: PathConstraints;
}

/** Constraints for pathfinding */
export interface PathConstraints {
  /** Maximum number of steps */
  max_steps?: number;

  /** Required patterns in path */
  required_patterns?: string[];

  /** Patterns to avoid */
  excluded_patterns?: string[];

  /** Minimum success rate for procedures */
  min_success_rate?: SuccessRate;

  /** Required domains to stay within */
  allowed_domains?: Domain[];

  /** Maximum estimated effort */
  max_effort?: string;
}

/** Path result from pathfinding */
export interface PathResult {
  /** Sequence of entities forming the path */
  path: PathNode[];

  /** Overall confidence in this path */
  confidence: Confidence;

  /** Estimated success probability */
  success_probability: number;

  /** Total estimated effort */
  estimated_effort?: string;

  /** Why this path was chosen */
  explanation: string;
}

/** Node in a path */
export interface PathNode {
  /** Entity in the path */
  entity_id: EntityId;

  /** Entity type */
  entity_type: BaseEntity['type'];

  /** Role in path */
  role: 'start' | 'step' | 'bridge' | 'goal';

  /** How to get from previous node to this one */
  transition?: string;

  /** Supporting examples for this step */
  supporting_examples?: EntityId[];
}

// =============================================================================
// EMBEDDING TYPES
// =============================================================================

/** Embedding record for vector storage */
export interface EmbeddingRecord {
  /** Unique ID for this embedding */
  id: string;

  /** Source entity type */
  source_type: BaseEntity['type'];

  /** Source entity ID */
  source_id: EntityId;

  /** What was embedded (code, text, etc.) */
  content_type: 'code' | 'text' | 'description' | 'readme';

  /** Original content (truncated) */
  content: string;

  /** The embedding vector */
  vector: number[];

  /** Embedding model used */
  model: string;

  /** Programming language if code */
  language?: string;

  /** When embedded */
  created_at: Timestamp;
}
