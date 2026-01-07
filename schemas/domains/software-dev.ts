/**
 * Software Development Domain Schema
 *
 * Extends core schemas with software-dev specific attributes.
 */

import {
  Example,
  RepositoryExample,
  SnippetExample,
  Procedure,
  Concept,
  Goal,
  ProcedureStep,
  Confidence,
  EntityId,
  Timestamp,
} from '../core';

// =============================================================================
// SOFTWARE DEV EXAMPLES
// =============================================================================

/** Software development repository example */
export interface SoftwareDevRepository extends RepositoryExample {
  domain: 'software-dev';

  /** Application type */
  app_type:
    | 'web-app'
    | 'api'
    | 'cli'
    | 'library'
    | 'framework'
    | 'desktop'
    | 'mobile'
    | 'extension'
    | 'devtool'
    | 'other';

  /** Primary programming paradigm */
  paradigm?: 'oop' | 'functional' | 'procedural' | 'reactive' | 'mixed';

  /** API style if applicable */
  api_style?: 'rest' | 'graphql' | 'grpc' | 'soap' | 'websocket' | 'none';

  /** Database type if applicable */
  database_type?: 'sql' | 'nosql' | 'graph' | 'timeseries' | 'none';

  /** Authentication method if present */
  auth_method?: 'jwt' | 'session' | 'oauth' | 'api-key' | 'none';

  /** Code quality indicators */
  quality_indicators: CodeQualityIndicators;

  /** Detected code smells or anti-patterns */
  anti_patterns?: DetectedAntiPattern[];

  /** Entry points (main files) */
  entry_points: string[];

  /** Configuration files present */
  config_files: string[];
}

/** Software development code snippet */
export interface SoftwareDevSnippet extends SnippetExample {
  domain: 'software-dev';

  /** What problem this solves */
  solves: string;

  /** Prerequisites for using this snippet */
  prerequisites: string[];

  /** Where to place this code */
  placement: 'function' | 'class' | 'module' | 'config' | 'test' | 'script';

  /** Dependencies required */
  requires_dependencies: string[];

  /** Runtime requirements */
  runtime?: string;

  /** Tested with versions */
  tested_versions?: VersionCompatibility[];
}

// =============================================================================
// SOFTWARE DEV PROCEDURES
// =============================================================================

/** Software development procedure */
export interface SoftwareDevProcedure extends Procedure {
  domain: 'software-dev';

  /** Subdomain within software-dev */
  subdomain:
    | 'frontend'
    | 'backend'
    | 'fullstack'
    | 'database'
    | 'api'
    | 'auth'
    | 'testing'
    | 'debugging'
    | 'refactoring'
    | 'performance'
    | 'security'
    | 'deployment'
    | 'architecture';

  /** Language-specific procedure? */
  language_specific: boolean;

  /** Applicable languages */
  languages: string[];

  /** Applicable frameworks */
  frameworks: string[];

  /** Difficulty level */
  complexity: 'beginner' | 'intermediate' | 'advanced' | 'expert';

  /** Estimated lines of code to write */
  estimated_loc?: number;

  /** Common mistakes to avoid */
  common_mistakes: string[];

  /** Testing requirements */
  testing_requirements?: TestingRequirements;

  /** Security considerations */
  security_considerations?: string[];
}

/** Software development procedure step */
export interface SoftwareDevStep extends ProcedureStep {
  /** Tools commonly used for this step */
  tools: SoftwareDevTool[];

  /** Commands to run */
  commands?: CommandSpec[];

  /** Files typically modified */
  files_modified?: string[];

  /** Code patterns involved */
  code_patterns?: string[];
}

/** Tool specification */
export interface SoftwareDevTool {
  name: string;
  type: 'cli' | 'ide' | 'library' | 'service' | 'linter' | 'formatter';
  purpose: string;
  alternatives?: string[];
}

/** Command specification */
export interface CommandSpec {
  command: string;
  description: string;
  shell?: 'bash' | 'powershell' | 'cmd' | 'any';
  working_directory?: string;
  environment?: Record<string, string>;
}

// =============================================================================
// SOFTWARE DEV CONCEPTS
// =============================================================================

/** Software development concept */
export interface SoftwareDevConcept extends Concept {
  domain: 'software-dev';

  /** Concept category */
  category:
    | 'pattern'
    | 'principle'
    | 'paradigm'
    | 'technology'
    | 'technique'
    | 'architecture'
    | 'methodology'
    | 'standard';

  /** When to use this concept */
  when_to_use: string[];

  /** When NOT to use this concept */
  when_not_to_use: string[];

  /** Trade-offs */
  tradeoffs: Tradeoff[];

  /** Resources for learning more */
  learning_resources?: LearningResource[];

  /** Related technologies */
  related_technologies: string[];
}

/** Design pattern concept */
export interface DesignPatternConcept extends SoftwareDevConcept {
  category: 'pattern';

  /** Pattern classification */
  pattern_type: 'creational' | 'structural' | 'behavioral' | 'architectural' | 'concurrency';

  /** Problem this pattern solves */
  problem: string;

  /** The solution approach */
  solution: string;

  /** Participants in the pattern */
  participants: PatternParticipant[];

  /** Example implementation pseudocode */
  pseudocode?: string;
}

/** Participant in a design pattern */
export interface PatternParticipant {
  name: string;
  role: string;
  responsibilities: string[];
}

// =============================================================================
// SOFTWARE DEV GOALS
// =============================================================================

/** Software development goal */
export interface SoftwareDevGoal extends Goal {
  domain: 'software-dev';

  /** Goal category */
  category:
    | 'feature'
    | 'refactor'
    | 'bugfix'
    | 'optimization'
    | 'migration'
    | 'integration'
    | 'setup'
    | 'testing'
    | 'documentation';

  /** Scope of the goal */
  scope: 'file' | 'module' | 'service' | 'application' | 'system';

  /** Breaking changes involved? */
  breaking_changes: boolean;

  /** Backwards compatibility required? */
  backwards_compatible: boolean;

  /** Definition of done checklist */
  definition_of_done: string[];

  /** Related issues/tickets */
  related_issues?: string[];

  /** Required approvals */
  approvals_required?: string[];
}

// =============================================================================
// SUPPORTING TYPES
// =============================================================================

/** Code quality indicators */
export interface CodeQualityIndicators {
  /** Has tests? */
  has_tests: boolean;

  /** Test coverage percentage if detected */
  test_coverage?: number;

  /** Has CI/CD? */
  has_ci: boolean;

  /** Has linting configured? */
  has_linting: boolean;

  /** Has type checking? */
  has_type_checking: boolean;

  /** Documentation level */
  documentation_level: 'none' | 'minimal' | 'moderate' | 'comprehensive';

  /** Code organization score 0-1 */
  organization_score: Confidence;

  /** Dependency freshness */
  dependency_freshness: 'current' | 'slightly-outdated' | 'outdated' | 'unmaintained';
}

/** Detected anti-pattern */
export interface DetectedAntiPattern {
  name: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  locations: string[];
  description: string;
  suggestion: string;
}

/** Version compatibility */
export interface VersionCompatibility {
  technology: string;
  min_version: string;
  max_version?: string;
  tested_version: string;
}

/** Testing requirements */
export interface TestingRequirements {
  unit_tests: boolean;
  integration_tests: boolean;
  e2e_tests: boolean;
  minimum_coverage?: number;
  specific_scenarios?: string[];
}

/** Trade-off description */
export interface Tradeoff {
  aspect: string;
  pros: string[];
  cons: string[];
}

/** Learning resource */
export interface LearningResource {
  title: string;
  type: 'article' | 'video' | 'course' | 'book' | 'documentation' | 'tutorial';
  url: string;
  difficulty?: 'beginner' | 'intermediate' | 'advanced';
}

// =============================================================================
// QUERY EXTENSIONS
// =============================================================================

/** Software dev specific search filters */
export interface SoftwareDevSearchFilters {
  /** Filter by languages */
  languages?: string[];

  /** Filter by frameworks */
  frameworks?: string[];

  /** Filter by architecture type */
  architecture_types?: string[];

  /** Filter by app type */
  app_types?: string[];

  /** Filter by complexity */
  complexity?: ('beginner' | 'intermediate' | 'advanced' | 'expert')[];

  /** Filter by patterns present */
  patterns?: string[];

  /** Minimum test coverage */
  min_test_coverage?: number;

  /** Has CI/CD? */
  has_ci?: boolean;
}
