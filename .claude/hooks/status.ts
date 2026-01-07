#!/usr/bin/env npx ts-node
/**
 * System Status Command
 *
 * Quick overview of meta-orchestrator system health and metrics.
 * Run with: node .claude/hooks/dist/status.js
 */

import * as fs from 'fs';
import * as path from 'path';

// =============================================================================
// Paths
// =============================================================================

const STATE_ROOT = path.join(process.cwd(), '.claude', 'orchestrator-state');
const BEHAVIOR_FILE = path.join(process.cwd(), '.claude', 'behavior', 'rules.json');
const BLACKBOARD_INDEX = path.join(STATE_ROOT, 'blackboard', 'index.json');
const CAPABILITIES_FILE = path.join(STATE_ROOT, 'capabilities', 'registry.json');

// =============================================================================
// Helpers
// =============================================================================

function readJson<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60000).toFixed(1)}m`;
}

// =============================================================================
// Status Sections
// =============================================================================

function getSystemStatus(): void {
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log('║          META-ORCHESTRATOR SYSTEM STATUS                     ║');
  console.log('╚══════════════════════════════════════════════════════════════╝\n');
}

function getBehaviorRulesStatus(): void {
  console.log('┌─ BEHAVIOR RULES ─────────────────────────────────────────────┐');

  const rules = readJson<{ rules: Array<{ rule_id: string; enabled: boolean; applied_count: number }> }>(BEHAVIOR_FILE);

  if (!rules) {
    console.log('│  No behavior rules configured                               │');
  } else {
    const enabled = rules.rules.filter(r => r.enabled).length;
    const totalApplied = rules.rules.reduce((sum, r) => sum + r.applied_count, 0);
    console.log(`│  Total Rules: ${rules.rules.length.toString().padEnd(5)} │ Enabled: ${enabled.toString().padEnd(5)} │ Applications: ${totalApplied.toString().padEnd(5)} │`);
  }

  console.log('└──────────────────────────────────────────────────────────────┘\n');
}

function getBlackboardStatus(): void {
  console.log('┌─ BLACKBOARD ─────────────────────────────────────────────────┐');

  const index = readJson<Record<string, string>>(BLACKBOARD_INDEX);

  if (!index) {
    console.log('│  Blackboard empty or not initialized                        │');
  } else {
    const entryCount = Object.keys(index).length;
    console.log(`│  Active Entries: ${entryCount.toString().padEnd(48)} │`);
  }

  console.log('└──────────────────────────────────────────────────────────────┘\n');
}

function getCapabilityStatus(): void {
  console.log('┌─ CAPABILITIES ───────────────────────────────────────────────┐');

  interface Domain {
    enabled: boolean;
    total_tasks: number;
    success_rate: number | null;
  }

  const capabilities = readJson<{ domains: Record<string, Domain> }>(CAPABILITIES_FILE);

  if (!capabilities) {
    console.log('│  Capability registry not found                              │');
  } else {
    const domains = Object.entries(capabilities.domains);
    const enabledDomains = domains.filter(([, d]) => d.enabled).length;
    console.log(`│  Domains: ${enabledDomains}/${domains.length} enabled`.padEnd(63) + '│');

    for (const [name, domain] of domains.slice(0, 5)) {
      const successRate = domain.success_rate !== null
        ? `${(domain.success_rate * 100).toFixed(0)}%`
        : 'N/A';
      const line = `│    ${name.padEnd(20)} Tasks: ${domain.total_tasks.toString().padEnd(5)} Success: ${successRate.padEnd(6)}│`;
      console.log(line);
    }
    if (domains.length > 5) {
      console.log(`│    ... and ${domains.length - 5} more domains`.padEnd(63) + '│');
    }
  }

  console.log('└──────────────────────────────────────────────────────────────┘\n');
}

function getStateDirectoryStatus(): void {
  console.log('┌─ STATE DIRECTORIES ──────────────────────────────────────────┐');

  const dirs = [
    { name: 'orchestrator-state', path: STATE_ROOT },
    { name: 'behavior', path: path.join(process.cwd(), '.claude', 'behavior') },
    { name: 'mcp-state', path: path.join(process.cwd(), '.claude', 'mcp-state') },
    { name: 'hooks/dist', path: path.join(process.cwd(), '.claude', 'hooks', 'dist') }
  ];

  for (const dir of dirs) {
    const exists = fs.existsSync(dir.path);
    let size = 0;
    let files = 0;

    if (exists) {
      try {
        const entries = fs.readdirSync(dir.path, { withFileTypes: true, recursive: true });
        for (const entry of entries) {
          if (entry.isFile()) {
            files++;
            try {
              const stat = fs.statSync(path.join(entry.parentPath || dir.path, entry.name));
              size += stat.size;
            } catch { /* ignore */ }
          }
        }
      } catch { /* ignore */ }
    }

    const status = exists ? '✓' : '✗';
    const line = `│  ${status} ${dir.name.padEnd(22)} Files: ${files.toString().padEnd(5)} Size: ${formatBytes(size).padEnd(8)}│`;
    console.log(line);
  }

  console.log('└──────────────────────────────────────────────────────────────┘\n');
}

function getConfigStatus(): void {
  console.log('┌─ CONFIGURATION ──────────────────────────────────────────────┐');

  interface Settings {
    orchestrator?: {
      enabled?: boolean;
      swarm?: {
        synthesisModel?: string;
        maxParallelWorkers?: number;
        aggressiveCompression?: boolean;
      };
    };
    mcpServers?: Record<string, unknown>;
  }

  const settings = readJson<Settings>(path.join(process.cwd(), '.claude', 'settings.json'));

  if (!settings) {
    console.log('│  settings.json not found                                    │');
  } else {
    const orchestratorEnabled = settings.orchestrator?.enabled ? '✓' : '✗';
    console.log(`│  Orchestrator: ${orchestratorEnabled}`.padEnd(63) + '│');

    if (settings.orchestrator?.swarm) {
      const swarm = settings.orchestrator.swarm;
      console.log(`│    Synthesis Model: ${(swarm.synthesisModel || 'default').padEnd(40)}│`);
      console.log(`│    Max Workers: ${(swarm.maxParallelWorkers?.toString() || '5').padEnd(44)}│`);
      console.log(`│    Compression: ${swarm.aggressiveCompression ? 'aggressive' : 'normal'}`.padEnd(63) + '│');
    }

    const mcpCount = Object.keys(settings.mcpServers || {}).length;
    console.log(`│  MCP Servers: ${mcpCount} configured`.padEnd(63) + '│');
  }

  console.log('└──────────────────────────────────────────────────────────────┘\n');
}

// =============================================================================
// Main
// =============================================================================

function main(): void {
  getSystemStatus();
  getConfigStatus();
  getBehaviorRulesStatus();
  getBlackboardStatus();
  getCapabilityStatus();
  getStateDirectoryStatus();

  console.log('Run "node .claude/hooks/dist/observability-exporter.js" for full report.\n');
}

main();
