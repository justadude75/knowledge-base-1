#!/usr/bin/env npx ts-node
/**
 * Adaptive Router (Pragmatic Edition)
 *
 * Integrates:
 * - Complexity classification (bypass mode)
 * - Pattern detection (learned behaviors)
 * - Capability registry (performance tracking)
 * - BEHAVIOR MODIFIER (auto-applies learned rules)
 *
 * This is the intelligence layer that routes tasks to appropriate execution modes
 * based on both classification heuristics AND learned patterns.
 *
 * NEW: Behavior rules are automatically applied and persisted in .claude/behavior/
 */

import * as fs from 'fs';
import * as path from 'path';
import { applyBehaviorRules, syncFromPatterns, type BehaviorModification } from './lib/behavior-modifier.js';

// =============================================================================
// Directories
// =============================================================================

const STATE_DIR = path.join(process.cwd(), '.claude', 'orchestrator-state');
const PATTERNS_DIR = path.join(process.cwd(), '.claude', 'state', 'self-improvement', 'patterns');
const EXECUTIONS_DIR = path.join(process.cwd(), '.claude', 'state', 'executions');
const CAPABILITY_REGISTRY = path.join(STATE_DIR, 'capabilities', 'registry.json');
const ROUTING_STATE = path.join(STATE_DIR, 'routing', 'adaptive-state.json');

// =============================================================================
// Types
// =============================================================================

type ExecutionMode = 'bypass' | 'augmented' | 'coordinated' | 'swarm' | 'question';

interface Pattern {
  pattern_id: string;
  type: string;
  description: string;
  conditions: Array<{ field: string; operator: string; value: unknown }>;
  success_rate: number;
  confidence: number;
  recommended_actions: string[];
  occurrence_count: number;
}

interface CapabilityRegistry {
  domains: Record<string, {
    enabled: boolean;
    confidence: number;
    success_rate: number | null;
    total_tasks: number;
    preferred_model: string;
  }>;
}

interface RoutingDecision {
  execution_mode: ExecutionMode;
  complexity_score: number;
  pattern_adjustments: PatternAdjustment[];
  capability_overrides: CapabilityOverride[];
  final_confidence: number;
  recommended_tools: string[];
  skip_hooks: string[];
  rationale: string[];
  model_override?: 'haiku' | 'sonnet' | 'opus';  // From behavior rules
  behavior_rules_applied: string[];              // IDs of applied rules
}

interface PatternAdjustment {
  pattern_id: string;
  adjustment: number;
  reason: string;
}

interface CapabilityOverride {
  domain: string;
  override_reason: string;
  original_confidence: number;
  adjusted_confidence: number;
}

interface AdaptiveState {
  last_updated: string;
  total_routings: number;
  mode_distribution: Record<ExecutionMode, number>;
  pattern_hit_rate: number;
  avg_confidence: number;
}

// =============================================================================
// Loaders
// =============================================================================

function loadPatterns(): Pattern[] {
  try {
    if (!fs.existsSync(PATTERNS_DIR)) return [];
    const files = fs.readdirSync(PATTERNS_DIR).filter(f => f.endsWith('.json'));
    return files.map(f => JSON.parse(fs.readFileSync(path.join(PATTERNS_DIR, f), 'utf-8')));
  } catch {
    return [];
  }
}

function loadCapabilityRegistry(): CapabilityRegistry | null {
  try {
    if (fs.existsSync(CAPABILITY_REGISTRY)) {
      return JSON.parse(fs.readFileSync(CAPABILITY_REGISTRY, 'utf-8'));
    }
  } catch {
    // Ignore
  }
  return null;
}

function loadRecentExecutions(limit: number = 50): Array<{
  domain: string;
  task_type: string;
  success: boolean;
  tools_used: Array<{ tool_name: string }>;
}> {
  try {
    if (!fs.existsSync(EXECUTIONS_DIR)) return [];

    const dates = fs.readdirSync(EXECUTIONS_DIR)
      .filter(d => d.match(/^\d{4}-\d{2}-\d{2}$/))
      .sort()
      .reverse()
      .slice(0, 7); // Last 7 days

    const executions: any[] = [];
    for (const date of dates) {
      const dateDir = path.join(EXECUTIONS_DIR, date);
      const files = fs.readdirSync(dateDir).filter(f => f.endsWith('.json'));
      for (const file of files) {
        if (executions.length >= limit) break;
        try {
          executions.push(JSON.parse(fs.readFileSync(path.join(dateDir, file), 'utf-8')));
        } catch {
          // Skip invalid files
        }
      }
    }
    return executions;
  } catch {
    return [];
  }
}

function loadAdaptiveState(): AdaptiveState {
  try {
    if (fs.existsSync(ROUTING_STATE)) {
      return JSON.parse(fs.readFileSync(ROUTING_STATE, 'utf-8'));
    }
  } catch {
    // Ignore
  }
  return {
    last_updated: new Date().toISOString(),
    total_routings: 0,
    mode_distribution: { bypass: 0, augmented: 0, coordinated: 0, swarm: 0, question: 0 },
    pattern_hit_rate: 0,
    avg_confidence: 0.5,
  };
}

function saveAdaptiveState(state: AdaptiveState): void {
  try {
    const dir = path.dirname(ROUTING_STATE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(ROUTING_STATE, JSON.stringify(state, null, 2));
  } catch (err) {
    console.error(`[AdaptiveRouter] Failed to save state: ${err}`);
  }
}

// =============================================================================
// Complexity Classification (from complexity-classifier.ts)
// =============================================================================

interface ComplexitySignal {
  name: string;
  value: number;
  weight: number;
}

function classifyComplexity(prompt: string): { score: number; signals: ComplexitySignal[] } {
  const lower = prompt.toLowerCase();
  const words = prompt.split(/\s+/).length;

  const signals: ComplexitySignal[] = [
    // Length signal
    {
      name: 'length',
      value: words < 20 ? 0.1 : words < 50 ? 0.3 : words < 150 ? 0.5 : words < 300 ? 0.7 : 0.9,
      weight: 0.15,
    },
    // Action complexity
    {
      name: 'action',
      value: /\b(refactor|redesign|architect|integrate|migrate)\b/.test(lower) ? 0.8 :
             /\b(implement|create|build|fix bug)\b/.test(lower) ? 0.5 :
             /\b(read|show|check|view|fix typo)\b/.test(lower) ? 0.2 : 0.4,
      weight: 0.25,
    },
    // Scope
    {
      name: 'scope',
      value: /\b(codebase|all files|everywhere|throughout)\b/.test(lower) ? 0.8 :
             /\b(this file|this function|just|only)\b/.test(lower) ? 0.2 : 0.4,
      weight: 0.2,
    },
    // Ambiguity
    {
      name: 'ambiguity',
      value: /\b(maybe|perhaps|not sure|or.*or)\b/.test(lower) ? 0.8 :
             /\b(specifically|exactly|must)\b/.test(lower) ? 0.1 : 0.3,
      weight: 0.2,
    },
    // Multi-domain indicators
    {
      name: 'domains',
      value: [
        /\b(implement|code|function)\b/.test(lower),
        /\b(test|verify)\b/.test(lower),
        /\b(document|readme)\b/.test(lower),
        /\b(deploy|docker)\b/.test(lower),
      ].filter(Boolean).length > 1 ? 0.7 : 0.3,
      weight: 0.2,
    },
  ];

  const totalWeight = signals.reduce((s, sig) => s + sig.weight, 0);
  const score = signals.reduce((s, sig) => s + sig.value * sig.weight, 0) / totalWeight;

  return { score, signals };
}

// =============================================================================
// Pattern Matching
// =============================================================================

function findMatchingPatterns(prompt: string, patterns: Pattern[]): Pattern[] {
  const lower = prompt.toLowerCase();
  const matched: Pattern[] = [];

  for (const pattern of patterns) {
    // Simple keyword matching for now
    let matches = false;

    for (const condition of pattern.conditions) {
      if (condition.field === 'domain' && typeof condition.value === 'string') {
        if (lower.includes(condition.value)) matches = true;
      }
      if (condition.field === 'task_type' && typeof condition.value === 'string') {
        if (lower.includes(condition.value)) matches = true;
      }
    }

    // Also match on description keywords
    const descWords = pattern.description.toLowerCase().split(/\s+/);
    if (descWords.some(w => w.length > 4 && lower.includes(w))) {
      matches = true;
    }

    if (matches && pattern.confidence >= 0.6) {
      matched.push(pattern);
    }
  }

  return matched.sort((a, b) => b.confidence - a.confidence).slice(0, 5);
}

// =============================================================================
// Routing Logic
// =============================================================================

function route(prompt: string): RoutingDecision {
  // Step 0: Sync behavior rules from detected patterns (lightweight check)
  try {
    syncFromPatterns();
  } catch {
    // Non-blocking - patterns may not exist yet
  }

  // Step 1: Base complexity classification
  const { score: baseScore, signals } = classifyComplexity(prompt);

  // Step 1.5: Apply behavior rules (auto-learned modifications)
  let behaviorMod: BehaviorModification | null = null;
  try {
    behaviorMod = applyBehaviorRules({
      prompt,
      complexity: baseScore
    });
    if (behaviorMod.applied_rules.length > 0) {
      console.error(`[AdaptiveRouter] Applied ${behaviorMod.applied_rules.length} behavior rules`);
    }
  } catch {
    // Non-blocking
  }

  // Step 2: Load learned patterns
  const patterns = loadPatterns();
  const matchingPatterns = findMatchingPatterns(prompt, patterns);

  // Step 3: Apply pattern adjustments
  const patternAdjustments: PatternAdjustment[] = [];
  let adjustedScore = baseScore;

  for (const pattern of matchingPatterns) {
    let adjustment = 0;

    if (pattern.type === 'success_pattern' && pattern.success_rate > 0.8) {
      // High success rate pattern → can reduce complexity (simpler execution)
      adjustment = -0.1;
      patternAdjustments.push({
        pattern_id: pattern.pattern_id,
        adjustment,
        reason: `High success pattern (${(pattern.success_rate * 100).toFixed(0)}%) suggests simpler execution`,
      });
    }

    if (pattern.type === 'failure_pattern' && pattern.confidence > 0.7) {
      // Known failure pattern → increase complexity (more careful)
      adjustment = 0.15;
      patternAdjustments.push({
        pattern_id: pattern.pattern_id,
        adjustment,
        reason: `Known failure pattern detected - recommending more careful execution`,
      });
    }

    if (pattern.type === 'efficiency_pattern' && pattern.confidence > 0.7) {
      // Efficiency pattern → can reduce complexity
      adjustment = -0.05;
      patternAdjustments.push({
        pattern_id: pattern.pattern_id,
        adjustment,
        reason: `Efficiency pattern suggests optimized approach available`,
      });
    }

    adjustedScore = Math.max(0, Math.min(1, adjustedScore + adjustment));
  }

  // Step 4: Check capability registry for domain confidence
  const capabilityOverrides: CapabilityOverride[] = [];
  const registry = loadCapabilityRegistry();

  if (registry) {
    const lower = prompt.toLowerCase();
    for (const [domain, config] of Object.entries(registry.domains)) {
      // Check if prompt relates to this domain
      const domainKeywords: Record<string, RegExp> = {
        'software-dev': /\b(implement|code|function|class|fix|bug)\b/,
        'testing': /\b(test|verify|validate|spec)\b/,
        'documentation': /\b(document|readme|explain)\b/,
        'research': /\b(search|find|explore|analyze)\b/,
        'devops': /\b(deploy|docker|ci|cd|build)\b/,
      };

      if (domainKeywords[domain]?.test(lower)) {
        if (config.success_rate !== null && config.total_tasks >= 5) {
          // We have enough data to adjust based on actual performance
          if (config.success_rate > 0.8) {
            adjustedScore = Math.max(0, adjustedScore - 0.1);
            capabilityOverrides.push({
              domain,
              override_reason: 'High historical success rate',
              original_confidence: config.confidence,
              adjusted_confidence: config.confidence + 0.1,
            });
          } else if (config.success_rate < 0.5) {
            adjustedScore = Math.min(1, adjustedScore + 0.15);
            capabilityOverrides.push({
              domain,
              override_reason: 'Low historical success rate - recommending more careful approach',
              original_confidence: config.confidence,
              adjusted_confidence: config.confidence - 0.1,
            });
          }
        }
      }
    }
  }

  // Step 5: Determine execution mode
  const ambiguitySignal = signals.find(s => s.name === 'ambiguity');
  const isAmbiguous = ambiguitySignal && ambiguitySignal.value > 0.7;

  let execution_mode: ExecutionMode;
  let recommended_tools: string[];
  let skip_hooks: string[];
  const rationale: string[] = [];

  // Apply behavior rule modifications first
  if (behaviorMod) {
    skip_hooks = [...behaviorMod.skip_hooks];
    if (behaviorMod.applied_rules.length > 0) {
      rationale.push(`Behavior rules applied: ${behaviorMod.applied_rules.join(', ')}`);
    }
    if (behaviorMod.context_additions.length > 0) {
      rationale.push(`Context additions: ${behaviorMod.context_additions.length}`);
    }
  } else {
    skip_hooks = [];
  }

  if (isAmbiguous) {
    execution_mode = 'question';
    recommended_tools = [];
    skip_hooks.push('swarm-executor');
    rationale.push('Task appears ambiguous - requesting clarification');
  } else if (adjustedScore < 0.25) {
    execution_mode = 'bypass';
    recommended_tools = ['Read', 'Write', 'Edit', 'Glob', 'Grep'];
    skip_hooks.push('domain-router', 'checkpoint-handler', 'swarm-executor');
    rationale.push(`Simple task (score: ${(adjustedScore * 100).toFixed(0)}%) - direct execution`);
  } else if (adjustedScore < 0.45) {
    execution_mode = 'augmented';
    recommended_tools = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Task'];
    skip_hooks.push('checkpoint-handler', 'swarm-executor');
    rationale.push(`Medium task (score: ${(adjustedScore * 100).toFixed(0)}%) - augmented with recording`);
  } else if (adjustedScore < 0.7) {
    execution_mode = 'coordinated';
    recommended_tools = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Task', 'WebSearch'];
    skip_hooks.push('swarm-executor');
    rationale.push(`Complex task (score: ${(adjustedScore * 100).toFixed(0)}%) - coordinated execution`);
  } else {
    execution_mode = 'swarm';
    recommended_tools = ['*'];
    // Don't add to skip_hooks for swarm - keep behavior overrides
    rationale.push(`Very complex task (score: ${(adjustedScore * 100).toFixed(0)}%) - swarm orchestration`);
  }

  // Deduplicate skip_hooks
  skip_hooks = [...new Set(skip_hooks)];

  // Add pattern-based rationale
  if (patternAdjustments.length > 0) {
    rationale.push(`Applied ${patternAdjustments.length} pattern adjustment(s)`);
  }
  if (capabilityOverrides.length > 0) {
    rationale.push(`Applied ${capabilityOverrides.length} capability override(s)`);
  }

  // Calculate final confidence
  const patternBoost = matchingPatterns.length > 0 ? 0.1 : 0;
  const registryBoost = capabilityOverrides.length > 0 ? 0.05 : 0;
  const behaviorBoost = behaviorMod?.applied_rules.length ? 0.05 : 0;
  const final_confidence = Math.min(1, 0.6 + patternBoost + registryBoost + behaviorBoost);

  return {
    execution_mode,
    complexity_score: adjustedScore,
    pattern_adjustments: patternAdjustments,
    capability_overrides: capabilityOverrides,
    final_confidence,
    recommended_tools,
    skip_hooks,
    rationale,
    model_override: behaviorMod?.model_override,
    behavior_rules_applied: behaviorMod?.applied_rules || [],
  };
}

// =============================================================================
// Output Formatting
// =============================================================================

function formatOutput(decision: RoutingDecision): string {
  const modeEmoji: Record<ExecutionMode, string> = {
    bypass: '⚡',
    augmented: '📝',
    coordinated: '🎯',
    swarm: '🐝',
    question: '❓',
  };

  const lines = [
    `[AdaptiveRouter] ${modeEmoji[decision.execution_mode]} ${decision.execution_mode.toUpperCase()} mode`,
    `[AdaptiveRouter] Complexity: ${(decision.complexity_score * 100).toFixed(0)}% | Confidence: ${(decision.final_confidence * 100).toFixed(0)}%`,
  ];

  if (decision.model_override) {
    lines.push(`[AdaptiveRouter] Model Override: ${decision.model_override.toUpperCase()} (from behavior rules)`);
  }

  if (decision.behavior_rules_applied.length > 0) {
    lines.push(`[AdaptiveRouter] Behavior Rules: ${decision.behavior_rules_applied.length} applied`);
  }

  if (decision.pattern_adjustments.length > 0) {
    lines.push(`[AdaptiveRouter] Patterns: ${decision.pattern_adjustments.length} applied`);
  }

  if (decision.skip_hooks.length > 0 && decision.execution_mode !== 'swarm') {
    lines.push(`[AdaptiveRouter] Skipping: ${decision.skip_hooks.join(', ')}`);
  }

  return lines.join('\n');
}

// =============================================================================
// State Update
// =============================================================================

function updateState(decision: RoutingDecision): void {
  const state = loadAdaptiveState();

  state.total_routings++;
  state.mode_distribution[decision.execution_mode]++;
  state.pattern_hit_rate = decision.pattern_adjustments.length > 0
    ? (state.pattern_hit_rate * (state.total_routings - 1) + 1) / state.total_routings
    : (state.pattern_hit_rate * (state.total_routings - 1)) / state.total_routings;
  state.avg_confidence = (state.avg_confidence * (state.total_routings - 1) + decision.final_confidence) / state.total_routings;
  state.last_updated = new Date().toISOString();

  saveAdaptiveState(state);
}

// =============================================================================
// Main
// =============================================================================

async function main(): Promise<void> {
  let prompt = '';

  try {
    const stdin = fs.readFileSync(0, 'utf-8');
    if (stdin.trim()) {
      const input = JSON.parse(stdin);
      prompt = input.prompt || input.user_prompt || '';
    }
  } catch {
    // No input
  }

  if (!prompt) {
    process.exit(0);
  }

  const decision = route(prompt);

  // Save routing state for analysis
  const routingDir = path.join(STATE_DIR, 'routing');
  if (!fs.existsSync(routingDir)) fs.mkdirSync(routingDir, { recursive: true });
  fs.writeFileSync(
    path.join(routingDir, 'current-decision.json'),
    JSON.stringify({ ...decision, prompt: prompt.slice(0, 200), timestamp: new Date().toISOString() }, null, 2)
  );

  // Update adaptive state
  updateState(decision);

  // Output to stderr for visibility
  console.error(formatOutput(decision));

  // Output JSON to stdout
  console.log(JSON.stringify(decision));

  process.exit(0);
}

main().catch(err => {
  console.error(`[AdaptiveRouter] Error: ${err}`);
  process.exit(0);
});
