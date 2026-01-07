/**
 * MCP (Model Context Protocol) Interface Schema
 *
 * Defines the tools, resources, and prompts exposed by the knowledge base
 * MCP server for consumption by AI agents and orchestrators.
 */

import {
  BaseEntity,
  SearchQuery,
  PathfindQuery,
  PathResult,
  Domain,
  EntityId,
  Confidence,
  SuccessRate,
  Tag,
  Timestamp,
} from './core';

// =============================================================================
// MCP TOOL DEFINITIONS
// =============================================================================

/**
 * kb_search - Search across all knowledge types
 *
 * Primary search interface supporting semantic, keyword, and hybrid modes.
 */
export interface KbSearchTool {
  name: 'kb_search';
  description: 'Search the knowledge base for examples, procedures, concepts, and goals';
  inputSchema: {
    type: 'object';
    properties: {
      query: {
        type: 'string';
        description: 'Natural language search query';
      };
      types: {
        type: 'array';
        items: { enum: ['example', 'procedure', 'concept', 'goal', 'trace'] };
        description: 'Entity types to search (default: all)';
      };
      domain: {
        type: 'string';
        description: 'Knowledge domain to search within';
      };
      tags: {
        type: 'array';
        items: { type: 'string' };
        description: 'Required tags';
      };
      mode: {
        enum: ['semantic', 'keyword', 'hybrid'];
        description: 'Search mode (default: hybrid)';
      };
      limit: {
        type: 'number';
        description: 'Maximum results (default: 10, max: 50)';
      };
      min_confidence: {
        type: 'number';
        description: 'Minimum confidence threshold 0-1';
      };
      min_success_rate: {
        type: 'number';
        description: 'Minimum success rate threshold 0-1';
      };
    };
    required: ['query'];
  };
}

export interface KbSearchResult {
  results: SearchResultItem[];
  total_count: number;
  query_time_ms: number;
  search_mode: 'semantic' | 'keyword' | 'hybrid';
}

export interface SearchResultItem {
  entity: BaseEntity;
  score: number;
  match_type: 'semantic' | 'keyword' | 'tag';
  highlights?: string[];
}

/**
 * kb_pathfind - Find path from current state to goal
 *
 * Core pathfinding capability for goal-directed navigation.
 */
export interface KbPathfindTool {
  name: 'kb_pathfind';
  description: 'Find a path of procedures and examples from current state to goal';
  inputSchema: {
    type: 'object';
    properties: {
      current_state: {
        type: 'string';
        description: 'Description of current state or situation';
      };
      goal: {
        type: 'string';
        description: 'Description of desired goal or outcome';
      };
      current_entity_id: {
        type: 'string';
        description: 'Entity ID of current state if known';
      };
      goal_entity_id: {
        type: 'string';
        description: 'Entity ID of goal if known';
      };
      max_steps: {
        type: 'number';
        description: 'Maximum steps in path (default: 10)';
      };
      min_success_rate: {
        type: 'number';
        description: 'Minimum success rate for procedures (default: 0.5)';
      };
      required_patterns: {
        type: 'array';
        items: { type: 'string' };
        description: 'Patterns that must be in the path';
      };
      excluded_patterns: {
        type: 'array';
        items: { type: 'string' };
        description: 'Patterns to avoid in the path';
      };
      allowed_domains: {
        type: 'array';
        items: { type: 'string' };
        description: 'Domains to stay within';
      };
      num_paths: {
        type: 'number';
        description: 'Number of alternative paths to return (default: 3)';
      };
    };
    required: ['current_state', 'goal'];
  };
}

export interface KbPathfindResult {
  paths: PathResult[];
  query_time_ms: number;
  search_coverage: number; // How much of graph was explored
  fallback_used: boolean; // True if semantic fallback was needed
}

/**
 * kb_ingest - Add new knowledge to the system
 *
 * Ingestion endpoint for examples, procedures, and concepts.
 */
export interface KbIngestTool {
  name: 'kb_ingest';
  description: 'Add new knowledge (examples, procedures, concepts) to the knowledge base';
  inputSchema: {
    type: 'object';
    properties: {
      type: {
        enum: ['example', 'procedure', 'concept', 'goal'];
        description: 'Type of knowledge to add';
      };
      source_url: {
        type: 'string';
        description: 'For examples: URL to clone (GitHub repo URL)';
      };
      data: {
        type: 'object';
        description: 'For procedures/concepts/goals: structured entity data';
      };
      domain: {
        type: 'string';
        description: 'Knowledge domain';
      };
      tags: {
        type: 'array';
        items: { type: 'string' };
        description: 'Tags to apply';
      };
      analyze_depth: {
        enum: ['shallow', 'standard', 'deep'];
        description: 'For examples: analysis depth (default: standard)';
      };
    };
    required: ['type', 'domain'];
  };
}

export interface KbIngestResult {
  success: boolean;
  entity_id: EntityId;
  entity_type: string;
  created: boolean; // true if new, false if updated
  analysis_summary?: {
    patterns_detected: number;
    embeddings_created: number;
    relationships_created: number;
  };
  warnings?: string[];
}

/**
 * kb_learn - Record execution outcome for learning
 *
 * Feedback loop for improving success rates and path recommendations.
 */
export interface KbLearnTool {
  name: 'kb_learn';
  description: 'Record execution outcome to improve knowledge base recommendations';
  inputSchema: {
    type: 'object';
    properties: {
      procedure_id: {
        type: 'string';
        description: 'ID of procedure used';
      };
      example_id: {
        type: 'string';
        description: 'ID of example followed';
      };
      goal: {
        type: 'string';
        description: 'What was being attempted';
      };
      success: {
        type: 'boolean';
        description: 'Did the execution succeed?';
      };
      quality_score: {
        type: 'number';
        description: 'Quality of outcome 0-1';
      };
      duration_ms: {
        type: 'number';
        description: 'How long the execution took';
      };
      learnings: {
        type: 'string';
        description: 'What was learned from this execution';
      };
      failure_reasons: {
        type: 'array';
        items: { type: 'string' };
        description: 'If failed, why';
      };
      context: {
        type: 'object';
        description: 'Environmental context during execution';
      };
      steps_taken: {
        type: 'array';
        description: 'Actual steps executed';
      };
    };
    required: ['goal', 'success'];
  };
}

export interface KbLearnResult {
  trace_id: EntityId;
  metrics_updated: {
    procedure_success_rate?: number;
    example_success_rate?: number;
    paths_strengthened: number;
    paths_weakened: number;
  };
  insights_generated?: string[];
}

/**
 * kb_related - Get related knowledge
 *
 * Graph traversal to find connected entities.
 */
export interface KbRelatedTool {
  name: 'kb_related';
  description: 'Find knowledge related to a given entity';
  inputSchema: {
    type: 'object';
    properties: {
      entity_id: {
        type: 'string';
        description: 'ID of the entity to find relations for';
      };
      relation_types: {
        type: 'array';
        items: { type: 'string' };
        description: 'Types of relations to include';
      };
      direction: {
        enum: ['outgoing', 'incoming', 'both'];
        description: 'Direction of relations (default: both)';
      };
      depth: {
        type: 'number';
        description: 'How many hops to traverse (default: 1, max: 3)';
      };
      limit: {
        type: 'number';
        description: 'Maximum results per relation type';
      };
    };
    required: ['entity_id'];
  };
}

export interface KbRelatedResult {
  entity: BaseEntity;
  relations: RelationGroup[];
  total_related: number;
}

export interface RelationGroup {
  relation_type: string;
  direction: 'outgoing' | 'incoming';
  entities: RelatedEntity[];
}

export interface RelatedEntity {
  entity: BaseEntity;
  weight: number;
  path_length: number;
}

/**
 * kb_explain - Get detailed explanation of an entity
 *
 * Rich explanation with context, examples, and related knowledge.
 */
export interface KbExplainTool {
  name: 'kb_explain';
  description: 'Get a detailed explanation of a concept, procedure, or example';
  inputSchema: {
    type: 'object';
    properties: {
      entity_id: {
        type: 'string';
        description: 'ID of entity to explain';
      };
      depth: {
        enum: ['summary', 'detailed', 'comprehensive'];
        description: 'Level of detail (default: detailed)';
      };
      include_examples: {
        type: 'boolean';
        description: 'Include related examples (default: true)';
      };
      include_procedures: {
        type: 'boolean';
        description: 'Include related procedures (default: true)';
      };
      audience: {
        enum: ['beginner', 'intermediate', 'expert'];
        description: 'Target audience level';
      };
    };
    required: ['entity_id'];
  };
}

export interface KbExplainResult {
  entity: BaseEntity;
  explanation: string;
  key_points: string[];
  examples?: ExampleSummary[];
  procedures?: ProcedureSummary[];
  related_concepts?: ConceptSummary[];
  prerequisites?: string[];
  see_also?: EntityReference[];
}

export interface ExampleSummary {
  id: EntityId;
  name: string;
  description: string;
  relevance_score: number;
  source_url?: string;
}

export interface ProcedureSummary {
  id: EntityId;
  name: string;
  description: string;
  step_count: number;
  success_rate?: number;
}

export interface ConceptSummary {
  id: EntityId;
  name: string;
  definition: string;
  relation: string;
}

export interface EntityReference {
  id: EntityId;
  name: string;
  type: string;
  reason: string;
}

/**
 * kb_stats - Get knowledge base statistics
 *
 * Overview of knowledge base contents and health.
 */
export interface KbStatsTool {
  name: 'kb_stats';
  description: 'Get statistics about the knowledge base';
  inputSchema: {
    type: 'object';
    properties: {
      domain: {
        type: 'string';
        description: 'Get stats for specific domain (optional)';
      };
      include_health: {
        type: 'boolean';
        description: 'Include health metrics';
      };
    };
    required: [];
  };
}

export interface KbStatsResult {
  total_entities: EntityCounts;
  by_domain: Record<Domain, EntityCounts>;
  embeddings: {
    total: number;
    by_type: Record<string, number>;
  };
  graph: {
    nodes: number;
    edges: number;
    avg_connections: number;
  };
  health?: {
    stale_entities: number;
    low_confidence_entities: number;
    orphaned_entities: number;
    embedding_coverage: number;
  };
  last_updated: Timestamp;
  last_ingestion: Timestamp;
}

export interface EntityCounts {
  examples: number;
  procedures: number;
  concepts: number;
  goals: number;
  traces: number;
}

// =============================================================================
// MCP RESOURCE DEFINITIONS
// =============================================================================

/**
 * Resources exposed by the knowledge base MCP server
 */
export interface KbResources {
  /** Overall knowledge base statistics */
  'kb://stats': KbStatsResult;

  /** Domain-specific summary */
  'kb://domain/{domain}': DomainSummary;

  /** Entity details */
  'kb://entity/{id}': BaseEntity;

  /** Recent execution traces */
  'kb://traces/recent': RecentTraces;

  /** Top performing procedures */
  'kb://procedures/top': TopProcedures;

  /** Knowledge gaps (areas needing more knowledge) */
  'kb://gaps': KnowledgeGaps;
}

export interface DomainSummary {
  domain: Domain;
  entity_counts: EntityCounts;
  top_tags: TagCount[];
  top_patterns: PatternCount[];
  avg_success_rate: number;
  recent_additions: EntityReference[];
  coverage_assessment: string;
}

export interface TagCount {
  tag: string;
  count: number;
}

export interface PatternCount {
  pattern: string;
  count: number;
  avg_success_rate: number;
}

export interface RecentTraces {
  traces: TraceSummary[];
  success_rate: number;
  common_failures: string[];
}

export interface TraceSummary {
  id: EntityId;
  goal: string;
  success: boolean;
  timestamp: Timestamp;
  procedures_used: string[];
}

export interface TopProcedures {
  procedures: ProcedureRanking[];
}

export interface ProcedureRanking {
  id: EntityId;
  name: string;
  domain: string;
  success_rate: number;
  execution_count: number;
  avg_duration_ms: number;
}

export interface KnowledgeGaps {
  gaps: GapDescription[];
  recommendations: string[];
}

export interface GapDescription {
  domain: string;
  area: string;
  severity: 'low' | 'medium' | 'high';
  description: string;
  suggested_examples?: string[];
}

// =============================================================================
// MCP SERVER CONFIGURATION
// =============================================================================

export interface KbMcpServerConfig {
  /** Server name */
  name: 'knowledge-base';

  /** Server version */
  version: string;

  /** Storage configuration */
  storage: {
    sqlite_path: string;
    lancedb_path: string;
    falkordb_host: string;
    falkordb_port: number;
  };

  /** Embedding configuration */
  embeddings: {
    model: string;
    batch_size: number;
    cache_enabled: boolean;
  };

  /** Search configuration */
  search: {
    default_limit: number;
    max_limit: number;
    semantic_weight: number;
    keyword_weight: number;
  };

  /** Pathfinding configuration */
  pathfinding: {
    max_depth: number;
    beam_width: number;
    success_rate_weight: number;
    path_length_weight: number;
  };

  /** Learning configuration */
  learning: {
    ewma_decay: number;
    min_executions_for_rate: number;
    auto_weaken_failed_paths: boolean;
  };
}
