#!/usr/bin/env npx ts-node
/**
 * Observability Exporter Hook
 *
 * Runs on Stop event to:
 * - Generate system health report
 * - Export Prometheus metrics
 * - Update HTML dashboard
 * - Log session completion to audit trail
 *
 * Exit codes:
 * - 0: Continue (non-blocking)
 */

import * as path from 'path';
import {
  Observability,
  getSystemHealth,
  aggregateMetrics,
  exportPrometheusMetrics,
  exportDashboard,
  logAuditEvent
} from './lib/observability.js';

// =============================================================================
// Main
// =============================================================================

async function main(): Promise<void> {
  const startTime = Date.now();

  try {
    // 1. Get system health
    const health = getSystemHealth();

    // 2. Aggregate metrics
    const metrics = aggregateMetrics();

    // 3. Export Prometheus metrics
    exportPrometheusMetrics();

    // 4. Generate and export dashboard
    const dashboardPath = exportDashboard();

    // 5. Log to audit trail
    logAuditEvent('session_end', 'observability-exporter', {
      health_status: health.status,
      components_healthy: health.summary.healthy,
      components_total: health.summary.total,
      total_executions: metrics.executions.total,
      success_rate: metrics.executions.successRate,
      tokens_used: metrics.tokens.totalInput + metrics.tokens.totalOutput
    });

    // 6. Output summary
    const duration = Date.now() - startTime;
    console.error(`[Observability] Health: ${health.status.toUpperCase()} (${health.summary.healthy}/${health.summary.total} components)`);
    console.error(`[Observability] Executions: ${metrics.executions.total} total, ${(metrics.executions.successRate * 100).toFixed(1)}% success`);
    console.error(`[Observability] Dashboard: ${dashboardPath}`);
    console.error(`[Observability] Export completed in ${duration}ms`);

    // Check for issues
    if (health.status !== 'healthy') {
      const issues = health.components.filter(c => c.status !== 'healthy');
      console.error(`[Observability] Issues detected:`);
      for (const issue of issues) {
        console.error(`  - ${issue.name}: ${issue.message}`);
      }
    }

  } catch (error) {
    console.error(`[Observability] Error: ${error instanceof Error ? error.message : error}`);
    // Non-fatal - don't block session end
  }

  process.exit(0);
}

main();
