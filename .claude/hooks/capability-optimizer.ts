#!/usr/bin/env npx ts-node
/**
 * Capability Optimizer
 *
 * Phase 4 of Adaptive Intelligence Architecture:
 * - Monitor tier escalation patterns
 * - Identify unused MCP servers
 * - Detect overlapping capabilities for consolidation
 *
 * Runs on Stop event to analyze capability usage and generate optimization recommendations.
 */

import * as fs from 'fs';
import * as path from 'path';

// =============================================================================
// Directories
// =============================================================================

const STATE_DIR = path.join(process.cwd(), '.claude', 'orchestrator-state');
const EXECUTIONS_DIR = path.join(process.cwd(), '.claude', 'state', 'executions');
const OPTIMIZER_STATE = path.join(STATE_DIR, 'capabilities', 'optimizer-state.json');
const RECOMMENDATIONS_FILE = path.join(STATE_DIR, 'capabilities', 'recommendations.json');
const SETTINGS_FILE = path.join(process.cwd(), '.claude', 'settings.json');

// =============================================================================
// Types
// =============================================================================

interface ToolUsage {
  tool_name: string;
  call_count: number;
  success_rate: number;
  avg_duration_ms?: number;
}

interface ExecutionRecord {
  execution_id: string;
  timestamp: string;
  domain: string;
  tools_used: ToolUsage[];
  success: boolean;
}

interface TierEscalation {
  from_tier: number;
  to_tier: number;
  trigger_tool: string;
  count: number;
  success_rate_after: number;
}

interface CapabilityUsage {
  capability: string;
  tier: number;
  total_uses: number;
  success_rate: number;
  last_used: string;
  domains_used_in: string[];
}

interface OptimizationRecommendation {
  type: 'prune' | 'consolidate' | 'promote' | 'demote' | 'add';
  priority: 'high' | 'medium' | 'low';
  capability: string;
  reason: string;
  impact: string;
  action: string;
}

interface OptimizerState {
  last_run: string;
  executions_analyzed: number;
  tier_escalations: TierEscalation[];
  capability_usage: CapabilityUsage[];
  unused_mcps: string[];
  overlapping_capabilities: Array<{ capabilities: string[]; overlap_reason: string }>;
}

// =============================================================================
// Capability Tiers
// =============================================================================

const CAPABILITY_TIERS: Record<string, number> = {
  // Tier 0 - Native (Zero overhead)
  'Read': 0, 'Write': 0, 'Edit': 0, 'Glob': 0, 'Grep': 0,
  'Bash': 0, 'Task': 0, 'TodoWrite': 0, 'AskUserQuestion': 0,

  // Tier 1 - Augmentation (Low overhead)
  'WebSearch': 1, 'WebFetch': 1,
  'mcp__context7': 1, 'mcp__plugin_context7_context7__resolve-library-id': 1,
  'mcp__plugin_context7_context7__query-docs': 1,

  // Tier 2 - Specialized (Medium overhead)
  'mcp__playwright': 2, 'mcp__browser': 2,
  'mcp__serena': 2, 'mcp__code_analysis': 2,

  // Tier 3 - Isolated (High overhead)
  'mcp__docker': 3, 'mcp__sandbox': 3,
  'mcp__database': 3, 'mcp__external_api': 3,
};

function getTier(toolName: string): number {
  // Check exact match
  if (CAPABILITY_TIERS[toolName] !== undefined) {
    return CAPABILITY_TIERS[toolName];
  }

  // Check prefix match for MCP tools
  for (const [key, tier] of Object.entries(CAPABILITY_TIERS)) {
    if (toolName.startsWith(key)) {
      return tier;
    }
  }

  // Default to Tier 1 for unknown tools
  return 1;
}

// =============================================================================
// Data Loading
// =============================================================================

function loadExecutions(days: number = 7): ExecutionRecord[] {
  const records: ExecutionRecord[] = [];
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - days);
  const cutoffKey = cutoffDate.toISOString().split('T')[0];

  try {
    if (!fs.existsSync(EXECUTIONS_DIR)) return records;

    const dates = fs.readdirSync(EXECUTIONS_DIR)
      .filter(d => d.match(/^\d{4}-\d{2}-\d{2}$/) && d >= cutoffKey)
      .sort();

    for (const date of dates) {
      const dateDir = path.join(EXECUTIONS_DIR, date);
      if (!fs.existsSync(dateDir)) continue;

      const files = fs.readdirSync(dateDir).filter(f => f.endsWith('.json'));
      for (const file of files) {
        try {
          records.push(JSON.parse(fs.readFileSync(path.join(dateDir, file), 'utf-8')));
        } catch {
          // Skip invalid files
        }
      }
    }
  } catch {
    // Ignore errors
  }

  return records;
}

function loadSettings(): { mcpServers: Record<string, unknown> } | null {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
    }
  } catch {
    // Ignore
  }
  return null;
}

function loadOptimizerState(): OptimizerState {
  try {
    if (fs.existsSync(OPTIMIZER_STATE)) {
      return JSON.parse(fs.readFileSync(OPTIMIZER_STATE, 'utf-8'));
    }
  } catch {
    // Ignore
  }
  return {
    last_run: new Date(0).toISOString(),
    executions_analyzed: 0,
    tier_escalations: [],
    capability_usage: [],
    unused_mcps: [],
    overlapping_capabilities: [],
  };
}

function saveOptimizerState(state: OptimizerState): void {
  try {
    const dir = path.dirname(OPTIMIZER_STATE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(OPTIMIZER_STATE, JSON.stringify(state, null, 2));
  } catch {
    // Ignore
  }
}

function saveRecommendations(recommendations: OptimizationRecommendation[]): void {
  try {
    const dir = path.dirname(RECOMMENDATIONS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(RECOMMENDATIONS_FILE, JSON.stringify({
      generated_at: new Date().toISOString(),
      recommendations,
    }, null, 2));
  } catch {
    // Ignore
  }
}

// =============================================================================
// Analysis Functions
// =============================================================================

function analyzeTierEscalations(records: ExecutionRecord[]): TierEscalation[] {
  const escalations: Map<string, TierEscalation> = new Map();

  for (const record of records) {
    if (!record.tools_used || record.tools_used.length < 2) continue;

    // Sort tools by their order in the execution (approximated by position)
    const toolsWithTier = record.tools_used.map(t => ({
      name: t.tool_name,
      tier: getTier(t.tool_name),
    }));

    // Detect tier escalations
    for (let i = 1; i < toolsWithTier.length; i++) {
      const prev = toolsWithTier[i - 1];
      const curr = toolsWithTier[i];

      if (curr.tier > prev.tier) {
        const key = `${prev.tier}->${curr.tier}:${curr.name}`;
        const existing = escalations.get(key) || {
          from_tier: prev.tier,
          to_tier: curr.tier,
          trigger_tool: curr.name,
          count: 0,
          success_rate_after: 0,
        };

        existing.count++;
        existing.success_rate_after = (existing.success_rate_after * (existing.count - 1) + (record.success ? 1 : 0)) / existing.count;
        escalations.set(key, existing);
      }
    }
  }

  return Array.from(escalations.values())
    .filter(e => e.count >= 2)
    .sort((a, b) => b.count - a.count);
}

function analyzeCapabilityUsage(records: ExecutionRecord[]): CapabilityUsage[] {
  const usage: Map<string, CapabilityUsage> = new Map();

  for (const record of records) {
    if (!record.tools_used) continue;

    for (const tool of record.tools_used) {
      const existing = usage.get(tool.tool_name) || {
        capability: tool.tool_name,
        tier: getTier(tool.tool_name),
        total_uses: 0,
        success_rate: 0,
        last_used: '',
        domains_used_in: [],
      };

      existing.total_uses += tool.call_count || 1;
      existing.success_rate = (existing.success_rate * (existing.total_uses - 1) + tool.success_rate) / existing.total_uses;
      existing.last_used = record.timestamp > existing.last_used ? record.timestamp : existing.last_used;

      if (record.domain && !existing.domains_used_in.includes(record.domain)) {
        existing.domains_used_in.push(record.domain);
      }

      usage.set(tool.tool_name, existing);
    }
  }

  return Array.from(usage.values()).sort((a, b) => b.total_uses - a.total_uses);
}

function findUnusedMCPs(settings: { mcpServers: Record<string, unknown> } | null, capabilityUsage: CapabilityUsage[]): string[] {
  if (!settings?.mcpServers) return [];

  const configuredMCPs = Object.keys(settings.mcpServers);
  const usedMCPs = new Set<string>();

  for (const cap of capabilityUsage) {
    if (cap.capability.startsWith('mcp__')) {
      // Extract MCP server name from tool name
      const parts = cap.capability.split('__');
      if (parts.length >= 2) {
        usedMCPs.add(parts[1]);
      }
    }
  }

  return configuredMCPs.filter(mcp => !usedMCPs.has(mcp));
}

function findOverlappingCapabilities(capabilityUsage: CapabilityUsage[]): Array<{ capabilities: string[]; overlap_reason: string }> {
  const overlaps: Array<{ capabilities: string[]; overlap_reason: string }> = [];

  // Group capabilities that are always used together
  const coOccurrence: Map<string, Set<string>> = new Map();

  // Known overlapping capability patterns
  const knownOverlaps = [
    { pattern: /search|grep|find/i, reason: 'Multiple search capabilities' },
    { pattern: /read|fetch|get/i, reason: 'Multiple data retrieval capabilities' },
    { pattern: /browser|playwright|puppeteer/i, reason: 'Multiple browser automation tools' },
  ];

  for (const { pattern, reason } of knownOverlaps) {
    const matching = capabilityUsage
      .filter(c => pattern.test(c.capability))
      .map(c => c.capability);

    if (matching.length > 1) {
      overlaps.push({ capabilities: matching, overlap_reason: reason });
    }
  }

  return overlaps;
}

// =============================================================================
// Recommendation Generation
// =============================================================================

function generateRecommendations(
  tierEscalations: TierEscalation[],
  capabilityUsage: CapabilityUsage[],
  unusedMCPs: string[],
  overlapping: Array<{ capabilities: string[]; overlap_reason: string }>
): OptimizationRecommendation[] {
  const recommendations: OptimizationRecommendation[] = [];

  // 1. Prune unused MCPs
  for (const mcp of unusedMCPs) {
    recommendations.push({
      type: 'prune',
      priority: 'medium',
      capability: mcp,
      reason: 'MCP server configured but never used in recent executions',
      impact: 'Reduces token overhead from unused tool definitions',
      action: `Remove "${mcp}" from mcpServers in settings.json`,
    });
  }

  // 2. Consolidate overlapping capabilities
  for (const overlap of overlapping) {
    // Find the most used capability in the overlap
    const usageCounts = overlap.capabilities.map(c => ({
      cap: c,
      count: capabilityUsage.find(u => u.capability === c)?.total_uses || 0,
    }));
    const mostUsed = usageCounts.sort((a, b) => b.count - a.count)[0];
    const leastUsed = usageCounts[usageCounts.length - 1];

    if (mostUsed && leastUsed && mostUsed.count > leastUsed.count * 2) {
      recommendations.push({
        type: 'consolidate',
        priority: 'low',
        capability: leastUsed.cap,
        reason: `${overlap.overlap_reason}: ${mostUsed.cap} is used ${mostUsed.count}x vs ${leastUsed.cap} at ${leastUsed.count}x`,
        impact: 'Simplifies tool selection and reduces cognitive overhead',
        action: `Consider removing ${leastUsed.cap} in favor of ${mostUsed.cap}`,
      });
    }
  }

  // 3. Promote frequently escalated tools
  for (const escalation of tierEscalations) {
    if (escalation.count >= 5 && escalation.success_rate_after > 0.8) {
      recommendations.push({
        type: 'promote',
        priority: 'high',
        capability: escalation.trigger_tool,
        reason: `Tier ${escalation.from_tier}→${escalation.to_tier} escalation happens ${escalation.count}x with ${(escalation.success_rate_after * 100).toFixed(0)}% success`,
        impact: 'Reduces unnecessary lower-tier attempts before escalation',
        action: `Consider using ${escalation.trigger_tool} earlier in similar tasks`,
      });
    }
  }

  // 4. Demote rarely used high-tier capabilities
  const highTierRarelyUsed = capabilityUsage.filter(c =>
    c.tier >= 2 &&
    c.total_uses < 3 &&
    new Date(c.last_used) < new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  );

  for (const cap of highTierRarelyUsed) {
    recommendations.push({
      type: 'demote',
      priority: 'low',
      capability: cap.capability,
      reason: `Tier ${cap.tier} capability used only ${cap.total_uses}x, last used ${cap.last_used.split('T')[0]}`,
      impact: 'May indicate over-provisioned capability that could be removed',
      action: `Evaluate if ${cap.capability} is still needed`,
    });
  }

  // 5. Add missing capabilities (based on frequent failures)
  const lowSuccessCapabilities = capabilityUsage.filter(c =>
    c.total_uses >= 5 && c.success_rate < 0.5
  );

  for (const cap of lowSuccessCapabilities) {
    recommendations.push({
      type: 'add',
      priority: 'medium',
      capability: cap.capability,
      reason: `${cap.capability} has ${(cap.success_rate * 100).toFixed(0)}% success rate over ${cap.total_uses} uses`,
      impact: 'Low success rate may indicate need for alternative or augmentation',
      action: `Investigate why ${cap.capability} fails frequently; consider alternatives`,
    });
  }

  return recommendations.sort((a, b) => {
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    return priorityOrder[a.priority] - priorityOrder[b.priority];
  });
}

// =============================================================================
// Main
// =============================================================================

async function main(): Promise<void> {
  const state = loadOptimizerState();
  const settings = loadSettings();
  const records = loadExecutions(14); // Last 2 weeks

  if (records.length < 5) {
    console.error('[CapabilityOptimizer] Not enough executions for analysis');
    process.exit(0);
  }

  console.error(`[CapabilityOptimizer] Analyzing ${records.length} executions`);

  // Run analyses
  const tierEscalations = analyzeTierEscalations(records);
  const capabilityUsage = analyzeCapabilityUsage(records);
  const unusedMCPs = findUnusedMCPs(settings, capabilityUsage);
  const overlapping = findOverlappingCapabilities(capabilityUsage);

  // Update state
  state.last_run = new Date().toISOString();
  state.executions_analyzed = records.length;
  state.tier_escalations = tierEscalations;
  state.capability_usage = capabilityUsage;
  state.unused_mcps = unusedMCPs;
  state.overlapping_capabilities = overlapping;

  saveOptimizerState(state);

  // Generate recommendations
  const recommendations = generateRecommendations(
    tierEscalations,
    capabilityUsage,
    unusedMCPs,
    overlapping
  );

  if (recommendations.length > 0) {
    saveRecommendations(recommendations);
    console.error(`[CapabilityOptimizer] Generated ${recommendations.length} recommendation(s)`);

    // Log high priority recommendations
    const highPriority = recommendations.filter(r => r.priority === 'high');
    if (highPriority.length > 0) {
      console.error(`[CapabilityOptimizer] High priority:`);
      for (const rec of highPriority) {
        console.error(`  - ${rec.type}: ${rec.capability} (${rec.reason})`);
      }
    }
  }

  process.exit(0);
}

main().catch(err => {
  console.error(`[CapabilityOptimizer] Error: ${err}`);
  process.exit(0);
});
