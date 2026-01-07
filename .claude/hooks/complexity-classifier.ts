#!/usr/bin/env npx ts-node
/**
 * Complexity Classifier
 *
 * Classifies task complexity to enable bypass mode for simple tasks.
 * Replaces rigid domain routing with adaptive complexity-based routing.
 *
 * Output modes:
 * - BYPASS: Direct execution, minimal hooks (simple tasks)
 * - AUGMENTED: Recording + context retrieval (medium tasks)
 * - COORDINATED: Domain routing + checkpoints (complex tasks)
 * - SWARM: Full multi-agent orchestration (very complex tasks)
 * - QUESTION: Ask user for clarification (ambiguous tasks)
 */

import * as fs from 'fs';
import * as path from 'path';

// =============================================================================
// Types
// =============================================================================

type ExecutionMode = 'bypass' | 'augmented' | 'coordinated' | 'swarm' | 'question';

interface ClassificationResult {
  complexity_score: number;  // 0-1
  execution_mode: ExecutionMode;
  confidence: number;
  signals: ComplexitySignal[];
  recommended_capabilities: string[];
  skip_hooks: string[];
}

interface ComplexitySignal {
  name: string;
  value: number;
  weight: number;
  reason: string;
}

// =============================================================================
// Signal Detectors
// =============================================================================

function detectPromptLength(prompt: string): ComplexitySignal {
  const words = prompt.split(/\s+/).length;
  let value: number;
  let reason: string;

  if (words < 20) {
    value = 0.1;
    reason = 'Very short prompt suggests simple task';
  } else if (words < 50) {
    value = 0.3;
    reason = 'Short prompt suggests straightforward task';
  } else if (words < 150) {
    value = 0.5;
    reason = 'Medium prompt length';
  } else if (words < 300) {
    value = 0.7;
    reason = 'Long prompt suggests detailed requirements';
  } else {
    value = 0.9;
    reason = 'Very long prompt indicates complex task';
  }

  return { name: 'prompt_length', value, weight: 0.15, reason };
}

function detectActionComplexity(prompt: string): ComplexitySignal {
  const lower = prompt.toLowerCase();

  // Simple action indicators
  const simplePatterns = [
    /\b(read|show|display|print|list|check|view)\b/,
    /\b(fix typo|update comment|rename|add comment)\b/,
    /\bwhat is\b/,
    /\bhow do i\b/,
  ];

  // Medium complexity indicators
  const mediumPatterns = [
    /\b(implement|create|add|write|build)\b/,
    /\b(update|modify|change|edit)\b/,
    /\b(fix bug|debug|resolve)\b/,
  ];

  // High complexity indicators
  const complexPatterns = [
    /\b(refactor|redesign|architect|overhaul)\b/,
    /\b(integrate|migrate|upgrade)\b/,
    /\b(multi|multiple|several|all|across)\b/,
    /\b(end-to-end|full-stack|comprehensive)\b/,
  ];

  // Very high complexity indicators
  const swarmPatterns = [
    /\b(parallel|concurrent|swarm)\b/,
    /\b(ecosystem|system-wide|infrastructure)\b/,
    /\b(analyze.*implement|research.*build)\b/,
  ];

  let value = 0.4; // default medium
  let reason = 'Standard task complexity';

  if (swarmPatterns.some(p => p.test(lower))) {
    value = 0.9;
    reason = 'Swarm-level complexity indicators detected';
  } else if (complexPatterns.some(p => p.test(lower))) {
    value = 0.7;
    reason = 'Complex action verbs detected';
  } else if (mediumPatterns.some(p => p.test(lower))) {
    value = 0.5;
    reason = 'Medium complexity actions';
  } else if (simplePatterns.some(p => p.test(lower))) {
    value = 0.2;
    reason = 'Simple action verbs detected';
  }

  return { name: 'action_complexity', value, weight: 0.25, reason };
}

function detectScopeIndicators(prompt: string): ComplexitySignal {
  const lower = prompt.toLowerCase();

  // Narrow scope indicators
  const narrowPatterns = [
    /\bthis file\b/,
    /\bthis function\b/,
    /\bthis line\b/,
    /\bhere\b/,
    /\bjust\b/,
    /\bonly\b/,
    /\bsingle\b/,
  ];

  // Broad scope indicators
  const broadPatterns = [
    /\bthe codebase\b/,
    /\ball files\b/,
    /\beverywhere\b/,
    /\bacross\b/,
    /\bthroughout\b/,
    /\bentire\b/,
    /\bwhole\b/,
  ];

  let value = 0.4;
  let reason = 'Scope not clearly indicated';

  if (narrowPatterns.some(p => p.test(lower))) {
    value = 0.2;
    reason = 'Narrow scope indicated';
  } else if (broadPatterns.some(p => p.test(lower))) {
    value = 0.8;
    reason = 'Broad scope indicated';
  }

  return { name: 'scope', value, weight: 0.2, reason };
}

function detectDomainCount(prompt: string): ComplexitySignal {
  const lower = prompt.toLowerCase();

  const domains = {
    'software-dev': /\b(implement|code|function|class|module|api)\b/,
    'testing': /\b(test|verify|validate|coverage|spec)\b/,
    'documentation': /\b(document|readme|comment|explain|guide)\b/,
    'devops': /\b(deploy|docker|ci|cd|build|infrastructure)\b/,
    'research': /\b(search|find|explore|analyze|understand)\b/,
    'review': /\b(review|audit|check|quality)\b/,
  };

  const matchedDomains = Object.entries(domains)
    .filter(([_, pattern]) => pattern.test(lower))
    .map(([name]) => name);

  let value: number;
  let reason: string;

  if (matchedDomains.length === 0) {
    value = 0.3;
    reason = 'No specific domain detected';
  } else if (matchedDomains.length === 1) {
    value = 0.3;
    reason = `Single domain: ${matchedDomains[0]}`;
  } else if (matchedDomains.length === 2) {
    value = 0.6;
    reason = `Two domains: ${matchedDomains.join(', ')}`;
  } else {
    value = 0.85;
    reason = `Multiple domains: ${matchedDomains.join(', ')}`;
  }

  return { name: 'domain_count', value, weight: 0.2, reason };
}

function detectAmbiguity(prompt: string): ComplexitySignal {
  const lower = prompt.toLowerCase();

  // Ambiguity indicators
  const ambiguousPatterns = [
    /\bmaybe\b/,
    /\bperhaps\b/,
    /\bnot sure\b/,
    /\bi think\b/,
    /\bor\b.*\bor\b/,  // Multiple alternatives
    /\?.*\?/,  // Multiple questions
    /\beither.*or\b/,
  ];

  // Clear intent indicators
  const clearPatterns = [
    /\bspecifically\b/,
    /\bexactly\b/,
    /\bmust\b/,
    /\bshould\b/,
    /\bplease\b.*\b(do|make|create|fix)\b/,
  ];

  let value = 0.3;
  let reason = 'Intent reasonably clear';

  if (ambiguousPatterns.some(p => p.test(lower))) {
    value = 0.8;
    reason = 'Ambiguous intent detected - may need clarification';
  } else if (clearPatterns.some(p => p.test(lower))) {
    value = 0.1;
    reason = 'Clear intent expressed';
  }

  return { name: 'ambiguity', value, weight: 0.2, reason };
}

// =============================================================================
// Classification Logic
// =============================================================================

function classifyComplexity(prompt: string): ClassificationResult {
  const signals: ComplexitySignal[] = [
    detectPromptLength(prompt),
    detectActionComplexity(prompt),
    detectScopeIndicators(prompt),
    detectDomainCount(prompt),
    detectAmbiguity(prompt),
  ];

  // Weighted average
  const totalWeight = signals.reduce((sum, s) => sum + s.weight, 0);
  const weightedSum = signals.reduce((sum, s) => sum + (s.value * s.weight), 0);
  const complexity_score = weightedSum / totalWeight;

  // Check for ambiguity override
  const ambiguitySignal = signals.find(s => s.name === 'ambiguity');
  const isAmbiguous = ambiguitySignal && ambiguitySignal.value > 0.7;

  // Determine execution mode
  let execution_mode: ExecutionMode;
  let recommended_capabilities: string[];
  let skip_hooks: string[];

  if (isAmbiguous) {
    execution_mode = 'question';
    recommended_capabilities = [];
    skip_hooks = ['domain-router', 'swarm-executor'];
  } else if (complexity_score < 0.3) {
    execution_mode = 'bypass';
    recommended_capabilities = ['Read', 'Write', 'Edit', 'Glob', 'Grep'];
    skip_hooks = ['domain-router', 'checkpoint-handler', 'swarm-executor'];
  } else if (complexity_score < 0.5) {
    execution_mode = 'augmented';
    recommended_capabilities = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Task'];
    skip_hooks = ['checkpoint-handler', 'swarm-executor'];
  } else if (complexity_score < 0.75) {
    execution_mode = 'coordinated';
    recommended_capabilities = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Task', 'WebSearch', 'WebFetch'];
    skip_hooks = ['swarm-executor'];
  } else {
    execution_mode = 'swarm';
    recommended_capabilities = ['*'];
    skip_hooks = [];
  }

  // Calculate confidence based on signal agreement
  const signalValues = signals.map(s => s.value);
  const variance = signalValues.reduce((sum, v) =>
    sum + Math.pow(v - complexity_score, 2), 0) / signals.length;
  const confidence = Math.max(0.5, 1 - Math.sqrt(variance));

  return {
    complexity_score,
    execution_mode,
    confidence,
    signals,
    recommended_capabilities,
    skip_hooks,
  };
}

// =============================================================================
// Output Formatting
// =============================================================================

function formatOutput(result: ClassificationResult): string {
  const modeEmoji: Record<ExecutionMode, string> = {
    bypass: '⚡',
    augmented: '📝',
    coordinated: '🎯',
    swarm: '🐝',
    question: '❓',
  };

  const lines = [
    `[Complexity Classifier] Mode: ${modeEmoji[result.execution_mode]} ${result.execution_mode.toUpperCase()}`,
    `[Complexity Classifier] Score: ${(result.complexity_score * 100).toFixed(0)}% (confidence: ${(result.confidence * 100).toFixed(0)}%)`,
  ];

  if (result.skip_hooks.length > 0) {
    lines.push(`[Complexity Classifier] Skipping: ${result.skip_hooks.join(', ')}`);
  }

  return lines.join('\n');
}

// =============================================================================
// State Persistence
// =============================================================================

function saveClassification(result: ClassificationResult): void {
  const stateDir = path.join(process.cwd(), '.claude', 'orchestrator-state', 'routing');
  const stateFile = path.join(stateDir, 'current-classification.json');

  try {
    if (!fs.existsSync(stateDir)) {
      fs.mkdirSync(stateDir, { recursive: true });
    }
    fs.writeFileSync(stateFile, JSON.stringify({
      ...result,
      timestamp: new Date().toISOString(),
    }, null, 2));
  } catch (err) {
    console.error(`[Complexity] Failed to save state: ${err}`);
  }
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
    // No input or parse error
  }

  if (!prompt) {
    process.exit(0);
  }

  const result = classifyComplexity(prompt);
  saveClassification(result);

  // Output to stderr for visibility (doesn't block)
  console.error(formatOutput(result));

  // Output JSON for potential consumption by other hooks
  console.log(JSON.stringify(result));

  process.exit(0);
}

main().catch(err => {
  console.error(`[Complexity] Error: ${err}`);
  process.exit(0);
});
