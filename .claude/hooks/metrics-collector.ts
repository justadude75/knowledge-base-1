#!/usr/bin/env npx ts-node
/**
 * Metrics Collector Hook
 *
 * Collects execution metrics from tool usage and session activity.
 * Detects patterns and updates capability registry based on outcomes.
 *
 * Attached to Stop hook to collect final session metrics.
 *
 * Exit codes:
 * - 0: Continue with metrics summary in stdout
 */

import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  getSession,
  recordMetrics,
  updateCapability,
  getCapabilityRegistry
} from './lib/state-utils.js';
import { recordExperience, recordPattern, queryMemoriesAsync } from './lib/memory-utils.js';
import type { ExecutionMetrics, DomainType, ModelTier } from './lib/types.js';

// =============================================================================
// Configuration
// =============================================================================

const STATE_ROOT = path.join(process.cwd(), '.claude', 'orchestrator-state');
const METRICS_DIR = path.join(STATE_ROOT, 'metrics');
const PATTERNS_FILE = path.join(METRICS_DIR, 'detected-patterns.json');

interface PatternConfig {
  min_samples: number;
  success_threshold: number;
  failure_threshold: number;
}

const DEFAULT_PATTERN_CONFIG: PatternConfig = {
  min_samples: 10,
  success_threshold: 0.8,
  failure_threshold: 0.3
};

// =============================================================================
// Metrics Collection
// =============================================================================

interface MetricsInput {
  session_id?: string;
  task_type?: string;
  domain?: DomainType;
  model_used?: ModelTier;
  duration_ms?: number;
  token_usage?: { input: number; output: number };
  success?: boolean;
  error_count?: number;
  outcome_notes?: string;
}

function collectSessionMetrics(input: MetricsInput): ExecutionMetrics {
  const session = getSession();

  const metrics: ExecutionMetrics = {
    execution_id: `exec_${Date.now().toString(36)}_${uuidv4().slice(0, 8)}`,
    task_type: input.task_type || 'unknown',
    domain: input.domain || 'research',
    model_used: input.model_used || session?.model_tier || 'sonnet',
    timestamp: new Date().toISOString(),
    duration_ms: input.duration_ms || 0,
    token_usage: input.token_usage || { input: 0, output: 0 },
    success: input.success ?? true,
    error_count: input.error_count || 0,
    retry_count: 0,
    questions_asked: session?.questions_asked || 0,
    checkpoints_hit: session?.checkpoints_hit || 0,
    user_modifications: 0,
    tags: [],
    outcome_notes: input.outcome_notes
  };

  return metrics;
}

function deriveMetricsFromSession(): ExecutionMetrics | null {
  const session = getSession();
  // Skip if no session or session is not active (inactive, completed, failed)
  if (!session || !['active', 'paused'].includes(session.status)) return null;

  // Calculate duration from session start
  const startTime = new Date(session.started_at).getTime();
  const endTime = new Date().getTime();
  const durationMs = endTime - startTime;

  // Determine primary domain from session
  const primaryDomain = session.domains_used[0] || 'research';

  // Determine success based on task outcomes
  const success = session.tasks_failed === 0 ||
    (session.tasks_completed > 0 && session.tasks_completed > session.tasks_failed);

  return collectSessionMetrics({
    session_id: session.session_id,
    task_type: 'session',
    domain: primaryDomain as DomainType,
    model_used: session.model_tier,
    duration_ms: durationMs,
    token_usage: session.token_estimate,
    success,
    error_count: session.tasks_failed,
    outcome_notes: `Completed: ${session.tasks_completed}, Failed: ${session.tasks_failed}`
  });
}

// =============================================================================
// Pattern Detection
// =============================================================================

interface DetectedPattern {
  pattern_id: string;
  type: 'success' | 'failure' | 'efficiency' | 'preference';
  domain: DomainType;
  description: string;
  confidence: number;
  sample_count: number;
  detected_at: string;
  metadata: Record<string, unknown>;
}

interface PatternsStore {
  version: string;
  last_updated: string;
  patterns: DetectedPattern[];
}

function loadPatterns(): PatternsStore {
  try {
    if (fs.existsSync(PATTERNS_FILE)) {
      return JSON.parse(fs.readFileSync(PATTERNS_FILE, 'utf-8'));
    }
  } catch {
    // File doesn't exist or is corrupted
  }

  return {
    version: '1.0',
    last_updated: new Date().toISOString(),
    patterns: []
  };
}

function savePatterns(store: PatternsStore): void {
  store.last_updated = new Date().toISOString();
  fs.mkdirSync(path.dirname(PATTERNS_FILE), { recursive: true });
  fs.writeFileSync(PATTERNS_FILE, JSON.stringify(store, null, 2), 'utf-8');
}

async function detectPatterns(config: PatternConfig = DEFAULT_PATTERN_CONFIG): Promise<DetectedPattern[]> {
  const newPatterns: DetectedPattern[] = [];
  const registry = getCapabilityRegistry();

  if (!registry) return newPatterns;

  const store = loadPatterns();
  const existingPatternIds = new Set(store.patterns.map(p => p.pattern_id));

  // Check each domain for patterns
  for (const [domainName, domainCap] of Object.entries(registry.domains)) {
    const domain = domainName as DomainType;

    if (domainCap.total_tasks < config.min_samples) {
      continue; // Not enough samples
    }

    const successRate = domainCap.success_rate ?? 0;

    // High success pattern
    if (successRate >= config.success_threshold) {
      const patternId = `pattern_success_${domain}`;
      if (!existingPatternIds.has(patternId)) {
        const pattern: DetectedPattern = {
          pattern_id: patternId,
          type: 'success',
          domain,
          description: `High success rate (${(successRate * 100).toFixed(0)}%) in ${domain} tasks`,
          confidence: domainCap.confidence,
          sample_count: domainCap.total_tasks,
          detected_at: new Date().toISOString(),
          metadata: {
            success_rate: successRate,
            preferred_model: domainCap.preferred_model
          }
        };
        newPatterns.push(pattern);
        store.patterns.push(pattern);

        // Record as memory for future reference
        await recordPatternAsMemory(pattern);
      }
    }

    // Low success / high failure pattern
    if (successRate <= config.failure_threshold && domainCap.total_tasks >= config.min_samples) {
      const patternId = `pattern_failure_${domain}`;
      if (!existingPatternIds.has(patternId)) {
        const pattern: DetectedPattern = {
          pattern_id: patternId,
          type: 'failure',
          domain,
          description: `Low success rate (${(successRate * 100).toFixed(0)}%) in ${domain} tasks - may need different approach`,
          confidence: 1 - domainCap.confidence,
          sample_count: domainCap.total_tasks,
          detected_at: new Date().toISOString(),
          metadata: {
            success_rate: successRate,
            known_limitations: domainCap.known_limitations
          }
        };
        newPatterns.push(pattern);
        store.patterns.push(pattern);

        await recordPatternAsMemory(pattern);
      }
    }
  }

  if (newPatterns.length > 0) {
    savePatterns(store);
  }

  return newPatterns;
}

async function recordPatternAsMemory(pattern: DetectedPattern): Promise<void> {
  try {
    const session = getSession();
    recordPattern(
      pattern.domain,
      pattern.description,
      `Type: ${pattern.type}, Confidence: ${(pattern.confidence * 100).toFixed(0)}%`,
      [JSON.stringify(pattern.metadata)],
      session?.session_id || 'system'
    );
  } catch {
    // Non-fatal if memory recording fails
  }
}

// =============================================================================
// Capability Updates
// =============================================================================

function updateCapabilitiesFromMetrics(metrics: ExecutionMetrics): void {
  const settings = loadEvolutionSettings();

  if (!settings.enabled) return;

  // Update capability for the domain
  updateCapability(
    metrics.domain,
    metrics.success,
    settings.confidence_learning_rate
  );
}

interface EvolutionSettings {
  enabled: boolean;
  min_samples_for_pattern: number;
  confidence_learning_rate: number;
}

function loadEvolutionSettings(): EvolutionSettings {
  try {
    const settingsPath = path.join(process.cwd(), '.claude', 'settings.json');
    if (fs.existsSync(settingsPath)) {
      const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
      return {
        enabled: settings.orchestrator?.evolution?.enabled ?? true,
        min_samples_for_pattern: settings.orchestrator?.evolution?.min_samples_for_pattern ?? 10,
        confidence_learning_rate: settings.orchestrator?.evolution?.confidence_learning_rate ?? 0.1
      };
    }
  } catch {
    // Use defaults
  }

  return {
    enabled: true,
    min_samples_for_pattern: 10,
    confidence_learning_rate: 0.1
  };
}

// =============================================================================
// Experience Recording
// =============================================================================

async function recordSessionExperience(metrics: ExecutionMetrics): Promise<void> {
  const session = getSession();
  if (!session) return;

  try {
    const outcome = metrics.success ? 'success' : metrics.error_count > 0 ? 'failure' : 'partial';

    recordExperience(
      metrics.domain,
      metrics.task_type,
      outcome,
      `Duration: ${Math.round(metrics.duration_ms / 1000)}s, ` +
      `Tokens: ${metrics.token_usage.input + metrics.token_usage.output}, ` +
      `Checkpoints: ${metrics.checkpoints_hit}, ` +
      `${metrics.outcome_notes || ''}`,
      session.session_id,
      [metrics.model_used, metrics.domain]
    );

    // Check for similar past experiences
    const similarExperiences = await queryMemoriesAsync({
      query_text: `${metrics.task_type} ${metrics.domain}`,
      types: ['experience'],
      use_semantic: true,
      limit: 3
    });

    if (similarExperiences.memories.length > 0) {
      console.log(`[Metrics] Found ${similarExperiences.memories.length} similar past experiences`);
    }
  } catch {
    // Non-fatal
  }
}

// =============================================================================
// Output Formatting
// =============================================================================

function formatMetricsSummary(
  metrics: ExecutionMetrics,
  patterns: DetectedPattern[]
): string {
  const lines: string[] = [];

  lines.push('[Metrics Collector] Session metrics recorded');
  lines.push(`  Domain: ${metrics.domain}`);
  lines.push(`  Success: ${metrics.success ? 'Yes' : 'No'}`);
  lines.push(`  Duration: ${Math.round(metrics.duration_ms / 1000)}s`);
  lines.push(`  Tokens: ${metrics.token_usage.input + metrics.token_usage.output}`);

  if (patterns.length > 0) {
    lines.push('');
    lines.push('[Metrics Collector] New patterns detected:');
    for (const pattern of patterns) {
      lines.push(`  - ${pattern.type.toUpperCase()}: ${pattern.description}`);
    }
  }

  return lines.join('\n');
}

// =============================================================================
// Main Handler
// =============================================================================

async function main(): Promise<void> {
  // Read input from stdin
  let input = '';
  try {
    input = fs.readFileSync(0, 'utf-8');
  } catch {
    // No stdin
  }

  let metricsInput: MetricsInput = {};
  try {
    if (input.trim()) {
      metricsInput = JSON.parse(input);
    }
  } catch {
    // Parse failed
  }

  // Derive metrics from session if not provided
  let metrics: ExecutionMetrics | null;

  if (metricsInput.task_type) {
    metrics = collectSessionMetrics(metricsInput);
  } else {
    metrics = deriveMetricsFromSession();
  }

  if (!metrics) {
    // No active session, nothing to collect
    process.exit(0);
  }

  // Record metrics
  recordMetrics(metrics);

  // Update capabilities
  updateCapabilitiesFromMetrics(metrics);

  // Record experience for semantic search
  await recordSessionExperience(metrics);

  // Detect patterns
  const settings = loadEvolutionSettings();
  const patterns = await detectPatterns({
    min_samples: settings.min_samples_for_pattern,
    success_threshold: 0.8,
    failure_threshold: 0.3
  });

  // Output summary
  console.log(formatMetricsSummary(metrics, patterns));

  process.exit(0);
}

main().catch(err => {
  console.error(`Metrics collector error: ${err}`);
  process.exit(0);
});
