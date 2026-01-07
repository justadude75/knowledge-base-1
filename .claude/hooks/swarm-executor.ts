#!/usr/bin/env npx ts-node
/**
 * Swarm Executor
 *
 * Entry point for the /swarm skill. Orchestrates the swarm execution loop:
 * 1. Receives task from Claude
 * 2. Runs domain router to detect domains
 * 3. Returns execution plan for Claude to execute via Task tool
 *
 * This creates a feedback loop where:
 * - This script provides the plan
 * - Claude executes workers via Task tool
 * - Claude reports results back
 * - This script synthesizes and checkpoints
 */

import * as fs from 'fs';
import * as path from 'path';
import { routePrompt } from './domain-router.js';
import {
  SwarmCoordinator,
  createSwarmCoordinator,
  type SwarmTask,
  type WorkUnit
} from './lib/swarm-coordinator.js';
import type { DomainType, ModelTier } from './lib/types.js';

// New tool imports
import { compressAndStore, formatForContext, type CompressedOutput } from './lib/output-compressor.js';
import { getFileLockManager, type FileLock } from './lib/file-lock-manager.js';
import { validate as preflightValidate, formatValidationResult, needsValidation } from './lib/preflight-validator.js';
import { getBlackboard, post as postToBlackboard } from './lib/blackboard.js';
import { runGates, shouldBlockOnFailure, type GateRunResult } from './lib/quality-gates.js';
import { initializeBudget, getActiveBudget, recordUsage, getBudgetStatus, type BudgetTracker } from './lib/budget-tracker.js';

// OpenTelemetry tracing
import { OTel } from './lib/otel-instrumentation.js';

// Initialize OTEL at module load
OTel.init();

// =============================================================================
// Types
// =============================================================================

interface SwarmInput {
  action: 'init' | 'validate' | 'decompose' | 'next' | 'result' | 'synthesize' | 'status';
  task?: string;
  subtasks?: Array<{
    description: string;
    domain: DomainType;
    dependencies?: string[];
  }>;
  unit_id?: string;
  success?: boolean;
  output?: string;
  files_modified?: string[];
  error?: string;
  // New fields for enhanced functionality
  forceModel?: ModelTier;           // Override all workers to this model
  skip_validation?: boolean;        // Skip pre-flight validation
  skip_quality_gates?: boolean;     // Skip quality gates after results
  budget?: {
    token_limit?: number;
    cost_limit_usd?: number;
    time_limit_ms?: number;
  };
  tokens_used?: number;             // For budget tracking
}

interface SwarmOutput {
  status: 'ready' | 'validating' | 'executing' | 'checkpoint' | 'complete' | 'error';
  task_id?: string;
  message: string;
  instructions?: string;
  task_configs?: Array<{
    unit_id: string;
    prompt: string;
    model: string;
    description: string;
  }>;
  checkpoint?: {
    summary: string;
    options: string[];
  };
  final_output?: string;
  // New fields for enhanced functionality
  validation?: {
    ready: boolean;
    issues: string[];
    questions: string[];
    risks: string[];
    complexity: string;
  };
  quality_gates?: {
    passed: boolean;
    results: string[];
  };
  budget_status?: {
    tokens_used: number;
    cost_usd: number;
    percent_consumed: number;
    warnings: string[];
  };
}

// =============================================================================
// Main Handler
// =============================================================================

async function main(): Promise<void> {
  // Read input from stdin
  let inputStr = '';
  try {
    inputStr = fs.readFileSync(0, 'utf-8');
  } catch {
    // No stdin
  }

  let input: SwarmInput;
  try {
    input = JSON.parse(inputStr || '{}');
  } catch {
    console.error(JSON.stringify({
      status: 'error',
      message: 'Invalid JSON input'
    }));
    process.exit(1);
  }

  const coordinator = createSwarmCoordinator();
  let output: SwarmOutput;

  // Initialize budget tracking if provided
  if (input.budget) {
    initializeBudget(input.budget);
  }

  switch (input.action) {
    case 'init':
      output = await handleInit(coordinator, input);
      break;

    case 'validate':
      output = await handleValidate(coordinator, input);
      break;

    case 'decompose':
      output = await handleDecompose(coordinator, input);
      break;

    case 'next':
      output = await handleNext(coordinator);
      break;

    case 'result':
      output = await handleResult(coordinator, input);
      break;

    case 'synthesize':
      output = await handleSynthesize(coordinator);
      break;

    case 'status':
      output = await handleStatus(coordinator);
      break;

    default:
      output = {
        status: 'error',
        message: `Unknown action: ${input.action}. Valid actions: init, decompose, next, result, synthesize, status`
      };
  }

  console.log(JSON.stringify(output, null, 2));
}

// =============================================================================
// Action Handlers
// =============================================================================

async function handleInit(
  coordinator: SwarmCoordinator,
  input: SwarmInput
): Promise<SwarmOutput> {
  if (!input.task) {
    return {
      status: 'error',
      message: 'Missing required field: task'
    };
  }

  // Run domain router to detect domains
  const routingResult = routePrompt(input.task);

  // Initialize the swarm task
  const task = coordinator.initializeTask(input.task, routingResult);

  // Start OTEL trace for this swarm execution
  const { traceId, spanId } = OTel.swarm.execution(task.task_id, input.task);
  OTel.addSpanEvent(spanId, 'swarm.initialized', {
    primary_domain: routingResult.primary_domain,
    secondary_domains: routingResult.secondary_domains.join(','),
    routing_strategy: routingResult.routing_strategy
  });
  // Store trace context for later spans
  (task as SwarmTask & { traceId?: string; rootSpanId?: string }).traceId = traceId;
  (task as SwarmTask & { traceId?: string; rootSpanId?: string }).rootSpanId = spanId;

  return {
    status: 'ready',
    task_id: task.task_id,
    message: 'Swarm task initialized. Now decompose the task into work units.',
    instructions: `
## Swarm Task Initialized

Task ID: ${task.task_id}
Primary Domain: ${routingResult.primary_domain}
Secondary Domains: ${routingResult.secondary_domains.join(', ') || 'none'}
Routing Strategy: ${routingResult.routing_strategy}

### Next Step: Decompose

Analyze the task and break it into work units. For each unit specify:
- description: What the worker should do
- domain: Which domain handles it (${task.domains.join(', ')})
- dependencies: IDs of units that must complete first (optional)

Call swarm-executor with action: 'decompose' and subtasks array.

Example:
{
  "action": "decompose",
  "subtasks": [
    { "description": "Create user model with validation", "domain": "software-dev" },
    { "description": "Write unit tests for user model", "domain": "testing", "dependencies": ["unit_xxx"] }
  ]
}
`
  };
}

async function handleValidate(
  coordinator: SwarmCoordinator,
  input: SwarmInput
): Promise<SwarmOutput> {
  if (!input.task) {
    return {
      status: 'error',
      message: 'Missing required field: task'
    };
  }

  // Run pre-flight validation
  const validationResult = preflightValidate(input.task, {
    existing_files: [] // Could be populated from codebase scan
  });

  // Format validation output
  const validation = {
    ready: validationResult.ready,
    issues: validationResult.issues.map(i => `[${i.severity}] ${i.type}: ${i.description}`),
    questions: validationResult.questions.map(q => `[${q.importance}] ${q.question}`),
    risks: validationResult.risks.map(r => `[${r.likelihood}/${r.impact}] ${r.description}`),
    complexity: validationResult.estimated_complexity
  };

  if (!validationResult.ready) {
    return {
      status: 'validating',
      message: 'Task needs clarification before proceeding.',
      validation,
      instructions: `
## Pre-Flight Validation

The task requires attention before decomposition.

${formatValidationResult(validationResult)}

### Next Steps
1. Address any blocker issues
2. Answer clarifying questions
3. Consider risk mitigations
4. Then call action: 'init' to proceed
`
    };
  }

  // Validation passed - proceed to init
  return {
    status: 'ready',
    message: 'Validation passed. Ready to initialize swarm.',
    validation,
    instructions: `
## Validation Passed

Complexity: ${validationResult.estimated_complexity}
Suggested Domains: ${validationResult.suggested_domains.join(', ')}

Call action: 'init' with the task to proceed.
`
  };
}

async function handleDecompose(
  coordinator: SwarmCoordinator,
  input: SwarmInput
): Promise<SwarmOutput> {
  const task = coordinator.loadActiveTask();
  if (!task) {
    return {
      status: 'error',
      message: 'No active swarm task. Call init first.'
    };
  }

  if (!input.subtasks || input.subtasks.length === 0) {
    return {
      status: 'error',
      message: 'Missing or empty subtasks array'
    };
  }

  // Get routing result to build prompts
  const routingResult = routePrompt(task.description);

  // Decompose into work units
  const workUnits = coordinator.decomposeTask(task, routingResult, input.subtasks);

  // Trace decomposition
  const traceId = (task as SwarmTask & { traceId?: string }).traceId;
  const rootSpanId = (task as SwarmTask & { rootSpanId?: string }).rootSpanId;

  if (traceId && rootSpanId) {
    const decomposeSpanId = OTel.startSpan('swarm.decompose', {
      traceId,
      parentSpanId: rootSpanId,
      attributes: {
        'swarm.unit_count': workUnits.length,
        'swarm.domains': task.domains.join(',')
      }
    });

    // Create spans for each work unit
    for (const unit of workUnits) {
      OTel.addSpanEvent(decomposeSpanId, 'work_unit_created', {
        unit_id: unit.unit_id,
        domain: unit.domain,
        model: unit.model_tier
      });
    }
    OTel.endSpan(decomposeSpanId, 'ok');
  }

  // Get first batch of ready units
  const readyUnits = coordinator.getReadyUnits(task);
  const taskConfigs = coordinator.generateTaskConfigs(readyUnits);

  return {
    status: 'executing',
    task_id: task.task_id,
    message: `Task decomposed into ${workUnits.length} work units. ${readyUnits.length} ready for execution.`,
    instructions: `
## Work Units Created

Total units: ${workUnits.length}
Ready for execution: ${readyUnits.length}

### Execute Workers

Use the Task tool to spawn workers for each ready unit.
After each worker completes, report the result using action: 'result'.

Example Task tool call:
Task(
  prompt: "<worker prompt from task_configs>",
  model: "<model from task_configs>",
  subagent_type: "general-purpose",
  description: "<description from task_configs>"
)
`,
    task_configs: taskConfigs
  };
}

async function handleNext(coordinator: SwarmCoordinator): Promise<SwarmOutput> {
  const task = coordinator.loadActiveTask();
  if (!task) {
    return {
      status: 'error',
      message: 'No active swarm task.'
    };
  }

  // Check if complete
  if (coordinator.isComplete(task)) {
    return {
      status: 'checkpoint',
      task_id: task.task_id,
      message: 'All work units complete. Ready to synthesize.',
      checkpoint: {
        summary: coordinator.generateCheckpointSummary(task),
        options: ['Synthesize results', 'Retry failed units', 'Cancel']
      }
    };
  }

  // Get next batch of ready units
  const readyUnits = coordinator.getReadyUnits(task);

  if (readyUnits.length === 0) {
    // Units pending but not ready (waiting on dependencies)
    const pendingCount = task.work_units.filter(u => u.status === 'pending').length;
    const executingCount = task.work_units.filter(u => u.status === 'executing').length;

    return {
      status: 'executing',
      task_id: task.task_id,
      message: `Waiting for dependencies. Pending: ${pendingCount}, Executing: ${executingCount}`,
      task_configs: []
    };
  }

  const taskConfigs = coordinator.generateTaskConfigs(readyUnits);

  return {
    status: 'executing',
    task_id: task.task_id,
    message: `${readyUnits.length} work units ready for execution.`,
    task_configs: taskConfigs
  };
}

async function handleResult(
  coordinator: SwarmCoordinator,
  input: SwarmInput
): Promise<SwarmOutput> {
  const task = coordinator.loadActiveTask();
  if (!task) {
    return {
      status: 'error',
      message: 'No active swarm task.'
    };
  }

  if (!input.unit_id) {
    return {
      status: 'error',
      message: 'Missing required field: unit_id'
    };
  }

  // Start OTEL span for this result
  const traceId = (task as SwarmTask & { traceId?: string }).traceId;
  const rootSpanId = (task as SwarmTask & { rootSpanId?: string }).rootSpanId;
  const unit = task.work_units.find(u => u.unit_id === input.unit_id);
  let resultSpanId: string | undefined;

  if (traceId && rootSpanId && unit) {
    resultSpanId = OTel.swarm.worker(traceId, rootSpanId, input.unit_id, unit.domain, unit.model_tier);
    OTel.setSpanAttributes(resultSpanId, {
      'swarm.worker.success': input.success ?? false,
      'swarm.worker.output_length': input.output?.length ?? 0
    });
  }

  // ALWAYS compress output - aggressive context management
  // This is the key fix for "prompt too long" terminations
  let compressedOutput: CompressedOutput | null = null;
  const MAX_CONTEXT_OUTPUT = 150; // Very aggressive - prevents bloat

  if (input.output) {
    compressedOutput = compressAndStore(
      task.task_id,
      input.unit_id,
      input.output,
      input.files_modified || [],
      { max_summary_length: MAX_CONTEXT_OUTPUT, max_findings: 3 }
    );

    // ALWAYS post to blackboard - this is how workers communicate
    postToBlackboard(
      `worker:${input.unit_id}`,
      {
        summary: compressedOutput.summary,
        findings: compressedOutput.key_findings,
        files: compressedOutput.files_modified,
        full_path: compressedOutput.full_output_path,
        success: input.success ?? false
      },
      input.unit_id,
      ['worker-output', 'result', task.task_id]
    );

    console.error(`[SwarmExecutor] Compressed ${compressedOutput.original_tokens} -> ${compressedOutput.compressed_tokens} tokens (${compressedOutput.compression_ratio.toFixed(1)}x)`);
  }

  // Track budget usage if tokens provided
  if (input.tokens_used) {
    if (unit) {
      recordUsage(input.tokens_used, unit.model_tier);
    }
    // Add tokens to span
    if (resultSpanId) {
      OTel.setSpanAttributes(resultSpanId, {
        'swarm.worker.tokens_used': input.tokens_used
      });
    }
  }

  // End the worker span
  if (resultSpanId) {
    OTel.endSpan(resultSpanId, input.success ? 'ok' : 'error');
  }

  // Record the result (use compressed output in context)
  const outputForRecord = compressedOutput
    ? formatForContext(compressedOutput)
    : (input.output || '');

  coordinator.recordResult(
    task,
    input.unit_id,
    input.success ?? false,
    outputForRecord,
    input.files_modified || [],
    input.error
  );

  // Run quality gates if enabled and files were modified
  let qualityGatesResult: GateRunResult | null = null;
  if (!input.skip_quality_gates && input.files_modified && input.files_modified.length > 0) {
    const unit = task.work_units.find(u => u.unit_id === input.unit_id);
    qualityGatesResult = await runGates(unit?.domain, input.files_modified);

    // Block if required gates failed
    if (shouldBlockOnFailure(qualityGatesResult)) {
      return {
        status: 'checkpoint',
        task_id: task.task_id,
        message: 'Quality gates failed. Review required.',
        quality_gates: {
          passed: false,
          results: qualityGatesResult.results.map(r =>
            `${r.passed ? '✅' : '❌'} ${r.gate}: ${r.passed ? 'Passed' : r.error || 'Failed'}`
          )
        },
        checkpoint: {
          summary: `Quality gates failed for unit ${input.unit_id}.\n${qualityGatesResult.results.filter(r => !r.passed).map(r => r.output).join('\n')}`,
          options: ['Fix and retry', 'Skip gates', 'Cancel']
        }
      };
    }
  }

  // Get budget status
  const budgetStatus = getBudgetStatus();

  // Check if we need a checkpoint
  if (coordinator.needsCheckpoint(task, 'unit')) {
    return {
      status: 'checkpoint',
      task_id: task.task_id,
      message: 'Work unit recorded. Checkpoint required.',
      checkpoint: {
        summary: coordinator.generateCheckpointSummary(task),
        options: ['Continue', 'Pause', 'Cancel']
      },
      budget_status: budgetStatus ? {
        tokens_used: budgetStatus.usage.tokens_used,
        cost_usd: budgetStatus.usage.cost_usd,
        percent_consumed: budgetStatus.percent_consumed,
        warnings: budgetStatus.warnings
      } : undefined
    };
  }

  // Get next batch
  return handleNext(coordinator);
}

async function handleSynthesize(coordinator: SwarmCoordinator): Promise<SwarmOutput> {
  const task = coordinator.loadActiveTask();
  if (!task) {
    return {
      status: 'error',
      message: 'No active swarm task.'
    };
  }

  // Trace synthesis
  const traceId = (task as SwarmTask & { traceId?: string }).traceId;
  const rootSpanId = (task as SwarmTask & { rootSpanId?: string }).rootSpanId;

  if (traceId && rootSpanId) {
    const synthSpanId = OTel.swarm.synthesis(
      traceId,
      rootSpanId,
      task.work_units.filter(u => u.status === 'completed').length,
      'opus'
    );
    OTel.setSpanAttributes(synthSpanId, {
      'swarm.total_units': task.work_units.length,
      'swarm.completed_units': task.metrics.completed_units,
      'swarm.failed_units': task.metrics.failed_units
    });
    OTel.endSpan(synthSpanId, 'ok');

    // End the root span
    OTel.endSpan(rootSpanId, task.metrics.failed_units > 0 ? 'error' : 'ok');

    // Flush traces
    OTel.flush();
  }

  // Generate synthesis prompt for Opus
  const synthesisConfig = coordinator.generateSynthesisPrompt(task);

  // Also generate the basic summary
  const basicOutput = coordinator.synthesizeResults(task);
  coordinator.clearActiveTask();

  return {
    status: 'complete',
    task_id: task.task_id,
    message: 'Swarm execution complete. Use Opus for synthesis.',
    final_output: basicOutput,
    instructions: `
## Synthesis Ready

For best quality synthesis, spawn an Opus agent with the synthesis prompt.

### Option A: Quick Summary (above)
The basic summary is already generated above.

### Option B: Opus Synthesis (Recommended)
For comprehensive analysis, use the Task tool:

Task(
  prompt: "${synthesisConfig.prompt.slice(0, 200)}...",
  model: "opus",
  subagent_type: "general-purpose",
  description: "Synthesize swarm results"
)

### Blackboard Entries to Check:
${synthesisConfig.blackboard_keys.map(k => `- ${k}`).join('\n') || '(none)'}

### Detail Files to Read:
${synthesisConfig.detail_files.map(f => `- ${f}`).join('\n') || '(none)'}
`
  };
}

async function handleStatus(coordinator: SwarmCoordinator): Promise<SwarmOutput> {
  const task = coordinator.loadActiveTask();
  if (!task) {
    return {
      status: 'ready',
      message: 'No active swarm task. Use action: "init" to start a new swarm.'
    };
  }

  return {
    status: 'executing',
    task_id: task.task_id,
    message: coordinator.generateCheckpointSummary(task),
    instructions: `
Active swarm task: ${task.task_id}
Status: ${task.status}
Progress: ${task.metrics.completed_units}/${task.metrics.total_units} complete
Failed: ${task.metrics.failed_units}

Use action: 'next' to get the next batch of work units.
Use action: 'synthesize' to complete the swarm.
`
  };
}

// =============================================================================
// Run
// =============================================================================

main().catch(err => {
  console.error(JSON.stringify({
    status: 'error',
    message: `Swarm executor error: ${err.message}`
  }));
  process.exit(1);
});
