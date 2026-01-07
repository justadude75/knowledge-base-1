#!/usr/bin/env npx ts-node
/**
 * Capability Updater
 *
 * Runs on Stop event to:
 * 1. Analyze completed executions
 * 2. Update capability registry with actual performance data
 * 3. Trigger pattern detection when enough data accumulated
 *
 * This closes the feedback loop: execution → recording → patterns → routing → execution
 */

import * as fs from 'fs';
import * as path from 'path';

// =============================================================================
// Directories
// =============================================================================

const STATE_DIR = path.join(process.cwd(), '.claude', 'orchestrator-state');
const EXECUTIONS_DIR = path.join(process.cwd(), '.claude', 'state', 'executions');
const PATTERNS_DIR = path.join(process.cwd(), '.claude', 'state', 'self-improvement', 'patterns');
const CAPABILITY_REGISTRY = path.join(STATE_DIR, 'capabilities', 'registry.json');
const UPDATER_STATE = path.join(STATE_DIR, 'capabilities', 'updater-state.json');

// =============================================================================
// Types
// =============================================================================

interface CapabilityRegistry {
  version: string;
  last_updated: string;
  domains: Record<string, DomainConfig>;
  model_routing: Record<string, { best_for: string[]; avoid_for: string[] }>;
  global_limitations: string[];
}

interface DomainConfig {
  enabled: boolean;
  confidence: number;
  success_rate: number | null;
  total_tasks: number;
  preferred_model: string;
  sub_capabilities: Record<string, { confidence: number; success_rate: number | null }>;
  known_limitations: string[];
}

interface ExecutionRecord {
  execution_id: string;
  domain: string;
  task_type?: string;
  success: boolean;
  quality_score: number;
  duration_ms: number;
  tools_used: Array<{ tool_name: string; success_rate: number }>;
  errors: string[];
}

interface UpdaterState {
  last_run: string;
  executions_processed: number;
  last_pattern_detection: string;
  pattern_detection_threshold: number;
}

// =============================================================================
// Loaders
// =============================================================================

function loadRegistry(): CapabilityRegistry {
  try {
    if (fs.existsSync(CAPABILITY_REGISTRY)) {
      return JSON.parse(fs.readFileSync(CAPABILITY_REGISTRY, 'utf-8'));
    }
  } catch {
    // Ignore
  }

  // Return default registry
  return {
    version: '1.0',
    last_updated: new Date().toISOString(),
    domains: {
      'software-dev': { enabled: true, confidence: 0.7, success_rate: null, total_tasks: 0, preferred_model: 'sonnet', sub_capabilities: {}, known_limitations: [] },
      'research': { enabled: true, confidence: 0.8, success_rate: null, total_tasks: 0, preferred_model: 'haiku', sub_capabilities: {}, known_limitations: [] },
      'testing': { enabled: true, confidence: 0.7, success_rate: null, total_tasks: 0, preferred_model: 'sonnet', sub_capabilities: {}, known_limitations: [] },
      'documentation': { enabled: true, confidence: 0.8, success_rate: null, total_tasks: 0, preferred_model: 'sonnet', sub_capabilities: {}, known_limitations: [] },
      'devops': { enabled: true, confidence: 0.65, success_rate: null, total_tasks: 0, preferred_model: 'sonnet', sub_capabilities: {}, known_limitations: [] },
    },
    model_routing: {
      haiku: { best_for: ['exploration', 'simple_queries'], avoid_for: ['complex_logic', 'security'] },
      sonnet: { best_for: ['implementation', 'refactoring'], avoid_for: ['ambiguous_problems'] },
      opus: { best_for: ['architecture', 'security', 'debugging'], avoid_for: ['simple_tasks'] },
    },
    global_limitations: [],
  };
}

function saveRegistry(registry: CapabilityRegistry): void {
  try {
    const dir = path.dirname(CAPABILITY_REGISTRY);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    registry.last_updated = new Date().toISOString();
    fs.writeFileSync(CAPABILITY_REGISTRY, JSON.stringify(registry, null, 2));
    console.error('[CapabilityUpdater] Registry updated');
  } catch (err) {
    console.error(`[CapabilityUpdater] Failed to save registry: ${err}`);
  }
}

function loadUpdaterState(): UpdaterState {
  try {
    if (fs.existsSync(UPDATER_STATE)) {
      return JSON.parse(fs.readFileSync(UPDATER_STATE, 'utf-8'));
    }
  } catch {
    // Ignore
  }
  return {
    last_run: new Date(0).toISOString(),
    executions_processed: 0,
    last_pattern_detection: new Date(0).toISOString(),
    pattern_detection_threshold: 10,
  };
}

function saveUpdaterState(state: UpdaterState): void {
  try {
    const dir = path.dirname(UPDATER_STATE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(UPDATER_STATE, JSON.stringify(state, null, 2));
  } catch {
    // Ignore
  }
}

function loadRecentExecutions(since: string): ExecutionRecord[] {
  const records: ExecutionRecord[] = [];

  try {
    if (!fs.existsSync(EXECUTIONS_DIR)) return records;

    const dates = fs.readdirSync(EXECUTIONS_DIR)
      .filter(d => d.match(/^\d{4}-\d{2}-\d{2}$/))
      .filter(d => d >= since.split('T')[0])
      .sort();

    for (const date of dates) {
      const dateDir = path.join(EXECUTIONS_DIR, date);
      if (!fs.existsSync(dateDir)) continue;

      const files = fs.readdirSync(dateDir).filter(f => f.endsWith('.json'));
      for (const file of files) {
        try {
          const record = JSON.parse(fs.readFileSync(path.join(dateDir, file), 'utf-8'));
          if (record.timestamp && record.timestamp > since) {
            records.push(record);
          }
        } catch {
          // Skip invalid files
        }
      }
    }
  } catch {
    // Ignore
  }

  return records;
}

// =============================================================================
// Update Logic
// =============================================================================

function updateRegistryFromExecutions(registry: CapabilityRegistry, executions: ExecutionRecord[]): number {
  let updatesApplied = 0;

  // Group executions by domain
  const byDomain: Map<string, ExecutionRecord[]> = new Map();
  for (const exec of executions) {
    const domain = exec.domain || 'general';
    const group = byDomain.get(domain) || [];
    group.push(exec);
    byDomain.set(domain, group);
  }

  // Update each domain
  for (const [domain, domainExecs] of byDomain) {
    if (!registry.domains[domain]) {
      // Create new domain entry
      registry.domains[domain] = {
        enabled: true,
        confidence: 0.5,
        success_rate: null,
        total_tasks: 0,
        preferred_model: 'sonnet',
        sub_capabilities: {},
        known_limitations: [],
      };
    }

    const config = registry.domains[domain];
    const successCount = domainExecs.filter(e => e.success).length;
    const newSuccessRate = successCount / domainExecs.length;

    // Update with exponential moving average
    if (config.success_rate === null) {
      config.success_rate = newSuccessRate;
    } else {
      config.success_rate = config.success_rate * 0.7 + newSuccessRate * 0.3;
    }

    config.total_tasks += domainExecs.length;

    // Update confidence based on success rate and sample size
    const sampleConfidence = Math.min(config.total_tasks / 20, 1); // More samples = more confidence
    config.confidence = config.confidence * 0.8 + (config.success_rate * sampleConfidence) * 0.2;
    config.confidence = Math.max(0.3, Math.min(0.95, config.confidence));

    // Extract common errors as limitations
    const errors = domainExecs.flatMap(e => e.errors || []);
    const errorCounts: Map<string, number> = new Map();
    for (const error of errors) {
      const normalized = error.slice(0, 80);
      errorCounts.set(normalized, (errorCounts.get(normalized) || 0) + 1);
    }

    // Add frequent errors as known limitations
    for (const [error, count] of errorCounts) {
      if (count >= 2 && !config.known_limitations.some(l => l.includes(error.slice(0, 30)))) {
        config.known_limitations.push(`Recurring issue: ${error}`);
        if (config.known_limitations.length > 5) {
          config.known_limitations = config.known_limitations.slice(-5);
        }
      }
    }

    updatesApplied++;
  }

  return updatesApplied;
}

// =============================================================================
// Pattern Detection Trigger
// =============================================================================

function shouldRunPatternDetection(state: UpdaterState, newExecutions: number): boolean {
  const hoursSinceLastDetection = (Date.now() - new Date(state.last_pattern_detection).getTime()) / (1000 * 60 * 60);

  // Run if: enough new executions OR it's been a while
  return (
    (state.executions_processed + newExecutions) >= state.pattern_detection_threshold ||
    hoursSinceLastDetection > 24
  );
}

function triggerPatternDetection(): void {
  // This would ideally call the pattern detector
  // For now, just log that it should happen
  console.error('[CapabilityUpdater] Pattern detection threshold reached - patterns should be analyzed');

  // Create a trigger file that could be picked up by another process
  const triggerFile = path.join(PATTERNS_DIR, '.detection-trigger');
  try {
    if (!fs.existsSync(PATTERNS_DIR)) fs.mkdirSync(PATTERNS_DIR, { recursive: true });
    fs.writeFileSync(triggerFile, JSON.stringify({
      triggered_at: new Date().toISOString(),
      reason: 'threshold_reached',
    }));
  } catch {
    // Ignore
  }
}

// =============================================================================
// Main
// =============================================================================

async function main(): Promise<void> {
  const state = loadUpdaterState();
  const registry = loadRegistry();

  // Load executions since last run
  const executions = loadRecentExecutions(state.last_run);

  if (executions.length === 0) {
    console.error('[CapabilityUpdater] No new executions to process');
    process.exit(0);
  }

  console.error(`[CapabilityUpdater] Processing ${executions.length} new execution(s)`);

  // Update registry
  const updates = updateRegistryFromExecutions(registry, executions);
  if (updates > 0) {
    saveRegistry(registry);
    console.error(`[CapabilityUpdater] Updated ${updates} domain(s)`);
  }

  // Check if pattern detection should run
  if (shouldRunPatternDetection(state, executions.length)) {
    triggerPatternDetection();
    state.last_pattern_detection = new Date().toISOString();
    state.executions_processed = 0;
  } else {
    state.executions_processed += executions.length;
  }

  // Save state
  state.last_run = new Date().toISOString();
  saveUpdaterState(state);

  process.exit(0);
}

main().catch(err => {
  console.error(`[CapabilityUpdater] Error: ${err}`);
  process.exit(0);
});
