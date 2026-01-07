#!/usr/bin/env npx ts-node
/**
 * Domain Router Hook
 *
 * Analyzes user prompts to detect domain signals and route to appropriate
 * sub-orchestrators. Attached to UserPromptSubmit hook.
 *
 * Exit codes:
 * - 0: Continue with optional routing suggestion
 * - 2: Block to request clarification (message in stderr)
 */

import * as fs from 'fs';
import * as path from 'path';
import { getSession, updateSession, getDomainConfidence, getPreferredModel } from './lib/state-utils.js';
import type { DomainType, DomainSignal, DomainRoutingResult, ModelTier } from './lib/types.js';

// Re-export types for use by other modules
export type { DomainRoutingResult } from './lib/types.js';

// =============================================================================
// Domain Keywords and Patterns
// =============================================================================

const DOMAIN_KEYWORDS: Record<DomainType, string[]> = {
  'software-dev': [
    'implement', 'build', 'create', 'fix', 'refactor', 'feature', 'function',
    'class', 'module', 'component', 'code', 'add', 'update', 'change', 'modify',
    'write', 'develop', 'program'
  ],
  'research': [
    'find', 'search', 'explore', 'understand', 'analyze', 'what is', 'how does',
    'where is', 'explain', 'investigate', 'look for', 'discover', 'learn'
  ],
  'testing': [
    'test', 'verify', 'validate', 'coverage', 'spec', 'assertion', 'mock',
    'e2e', 'integration', 'unit test', 'qa', 'quality'
  ],
  'documentation': [
    'document', 'readme', 'explain', 'guide', 'comment', 'jsdoc', 'docstring',
    'api docs', 'wiki', 'manual'
  ],
  'devops': [
    'deploy', 'build', 'ci', 'cd', 'docker', 'kubernetes', 'infra', 'pipeline',
    'github actions', 'workflow', 'container', 'release'
  ],
  'data-analysis': [
    'data', 'analyze', 'report', 'visualize', 'metrics', 'statistics',
    'aggregate', 'query', 'dashboard', 'chart', 'graph'
  ],
  'code-review': [
    'review', 'security', 'audit', 'quality', 'vulnerability', 'best practice',
    'smell', 'pattern', 'check', 'inspect'
  ],
  'project-mgmt': [
    'plan', 'estimate', 'track', 'organize', 'prioritize', 'roadmap',
    'milestone', 'sprint', 'schedule', 'deadline'
  ],
  'browser-testing': [
    'browser', 'screenshot', 'navigate', 'click', 'webpage', 'website',
    'visual', 'playwright', 'selenium', 'headless', 'e2e', 'ui test',
    'page', 'element', 'button', 'form', 'input', 'dashboard', 'localhost'
  ]
};

const INTENT_PATTERNS: Record<DomainType, RegExp[]> = {
  'software-dev': [
    /(implement|build|create|write).*?(feature|function|class|component)/i,
    /(fix|debug|resolve).*?(bug|issue|error)/i,
    /(refactor|improve|optimize).*?(code|function|module)/i,
    /add.*?to.*?(file|module|class)/i
  ],
  'research': [
    /(find|search|look for).*?(file|function|class|pattern)/i,
    /(understand|explain|analyze).*?(code|architecture|pattern)/i,
    /(how|what|where|why).*?(does|is|work)/i
  ],
  'testing': [
    /(write|create|add).*?test/i,
    /(verify|validate|check).*?(behavior|output|result)/i,
    /(increase|improve).*?coverage/i
  ],
  'documentation': [
    /(write|create|update).*?(doc|readme|guide)/i,
    /(add|improve).*?(comment|documentation)/i,
    /explain.*?(code|function|api)/i
  ],
  'devops': [
    /(set up|configure|create).*?(ci|cd|pipeline|workflow)/i,
    /(deploy|release|publish).*?(app|service|package)/i,
    /(docker|container).*?(build|run|compose)/i
  ],
  'data-analysis': [
    /(analyze|process|transform).*?data/i,
    /(create|generate|build).*?(report|visualization|dashboard)/i,
    /(query|aggregate|summarize).*?(data|metrics)/i
  ],
  'code-review': [
    /(review|audit|check).*?(code|security|quality)/i,
    /(find|detect|identify).*?(vulnerability|issue|smell)/i,
    /(improve|enforce).*?(quality|standard|practice)/i
  ],
  'project-mgmt': [
    /(plan|organize|structure).*?(project|work|task)/i,
    /(estimate|scope).*?(work|effort|time)/i,
    /(create|define).*?(roadmap|milestone|sprint)/i
  ],
  'browser-testing': [
    /(navigate|go to|open|browse).*?(page|site|url|dashboard)/i,
    /(click|interact|fill).*?(button|element|form|input)/i,
    /(screenshot|capture|visual).*?(page|element|browser)/i,
    /(test|verify).*?(ui|interface|browser|visual)/i
  ]
};

// =============================================================================
// Signal Extraction
// =============================================================================

function extractSignals(prompt: string): DomainSignal[] {
  const signals: DomainSignal[] = [];
  const promptLower = prompt.toLowerCase();

  // Keyword matching
  for (const [domain, keywords] of Object.entries(DOMAIN_KEYWORDS) as [DomainType, string[]][]) {
    let matches = 0;
    for (const keyword of keywords) {
      if (promptLower.includes(keyword.toLowerCase())) {
        matches++;
      }
    }
    if (matches > 0) {
      signals.push({
        domain,
        strength: Math.min(matches * 0.2, 0.8),
        source: 'keyword'
      });
    }
  }

  // Intent pattern matching
  for (const [domain, patterns] of Object.entries(INTENT_PATTERNS) as [DomainType, RegExp[]][]) {
    for (const pattern of patterns) {
      if (pattern.test(prompt)) {
        signals.push({
          domain,
          strength: 0.7,
          source: 'intent'
        });
        break; // One intent match per domain is enough
      }
    }
  }

  return signals;
}

function aggregateSignals(signals: DomainSignal[]): Map<DomainType, number> {
  const scores = new Map<DomainType, number>();

  for (const signal of signals) {
    const current = scores.get(signal.domain) || 0;
    // Diminishing returns for multiple signals
    const addition = signal.strength * (1 - current * 0.5);
    scores.set(signal.domain, Math.min(current + addition, 1.0));
  }

  return scores;
}

// =============================================================================
// Routing Decision
// =============================================================================

function determineRouting(scores: Map<DomainType, number>): DomainRoutingResult {
  const sorted = [...scores.entries()].sort((a, b) => b[1] - a[1]);

  // No clear signals
  if (sorted.length === 0 || sorted[0][1] < 0.3) {
    return {
      primary_domain: 'research',
      secondary_domains: [],
      confidence: 0.3,
      routing_strategy: 'single',
      sub_orchestrator_prompts: []
    };
  }

  const [primary, primaryScore] = sorted[0];

  // Get confidence from capability registry
  const registryConfidence = getDomainConfidence(primary);
  const combinedConfidence = (primaryScore + registryConfidence) / 2;

  // Single domain - clear winner
  if (primaryScore > 0.7 && (sorted.length < 2 || sorted[1][1] < 0.4)) {
    return {
      primary_domain: primary,
      secondary_domains: [],
      confidence: combinedConfidence,
      routing_strategy: 'single',
      sub_orchestrator_prompts: [{
        domain: primary,
        model_tier: getPreferredModel(primary),
        domain_guide_path: `.claude/skills/domains/${primary}/SKILL.md`,
        worker_preamble: getWorkerPreamble(),
        checkpoint_required: false
      }]
    };
  }

  // Multi-domain - multiple strong signals
  const strongDomains = sorted.filter(([_, score]) => score > 0.5);
  if (strongDomains.length > 1) {
    return {
      primary_domain: primary,
      secondary_domains: strongDomains.slice(1).map(([d]) => d),
      confidence: combinedConfidence,
      routing_strategy: 'multi',
      sub_orchestrator_prompts: strongDomains.map(([domain]) => ({
        domain,
        model_tier: getPreferredModel(domain),
        domain_guide_path: `.claude/skills/domains/${domain}/SKILL.md`,
        worker_preamble: getWorkerPreamble(),
        checkpoint_required: true
      }))
    };
  }

  // Composite - need to combine approaches
  if (sorted.length > 1 && sorted[1][1] > 0.3) {
    return {
      primary_domain: primary,
      secondary_domains: [sorted[1][0]],
      confidence: combinedConfidence,
      routing_strategy: 'composite',
      sub_orchestrator_prompts: sorted.slice(0, 2).map(([domain]) => ({
        domain,
        model_tier: getPreferredModel(domain),
        domain_guide_path: `.claude/skills/domains/${domain}/SKILL.md`,
        worker_preamble: getWorkerPreamble(),
        checkpoint_required: true
      }))
    };
  }

  return {
    primary_domain: primary,
    secondary_domains: [],
    confidence: combinedConfidence,
    routing_strategy: 'single',
    sub_orchestrator_prompts: [{
      domain: primary,
      model_tier: getPreferredModel(primary),
      domain_guide_path: `.claude/skills/domains/${primary}/SKILL.md`,
      worker_preamble: getWorkerPreamble(),
      checkpoint_required: false
    }]
  };
}

function getWorkerPreamble(): string {
  return `CONTEXT: You are a WORKER agent, not an orchestrator.
RULES:
- Complete ONLY the task described below
- Use tools directly (Read, Write, Edit, Bash, etc.)
- Do NOT spawn sub-agents
- Do NOT use Task tool
- Report your results with absolute file paths
- If blocked, report the blocker - do not ask questions

TASK:`;
}

// =============================================================================
// Output Formatting
// =============================================================================

function formatRoutingMessage(result: DomainRoutingResult): string {
  const lines: string[] = [];

  lines.push(`[Domain Router] Primary: ${result.primary_domain} (confidence: ${(result.confidence * 100).toFixed(0)}%)`);

  if (result.secondary_domains.length > 0) {
    lines.push(`[Domain Router] Secondary: ${result.secondary_domains.join(', ')}`);
  }

  lines.push(`[Domain Router] Strategy: ${result.routing_strategy}`);

  return lines.join('\n');
}

function formatClarificationRequest(scores: Map<DomainType, number>): string {
  const sorted = [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);

  let message = '\nI detected multiple possible domains for this task:\n\n';

  sorted.forEach(([domain, score], i) => {
    message += `  [${i + 1}] ${domain} (${(score * 100).toFixed(0)}% match)\n`;
  });

  message += '\nWhich domain should I focus on? Or would you like me to proceed with the top match?\n';

  return message;
}

// =============================================================================
// Exported Functions
// =============================================================================

/**
 * Route a prompt to appropriate domains.
 * Can be called programmatically from other modules.
 */
export function routePrompt(prompt: string): DomainRoutingResult {
  const signals = extractSignals(prompt);
  const scores = aggregateSignals(signals);
  return determineRouting(scores);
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
    process.exit(0);
  }

  if (!input.trim()) {
    process.exit(0);
  }

  let prompt = input;
  try {
    const parsed = JSON.parse(input);
    prompt = parsed.prompt || parsed.user_prompt || input;
  } catch {
    // Input is raw prompt text
  }

  // Extract and aggregate signals
  const signals = extractSignals(prompt);
  const scores = aggregateSignals(signals);

  // Determine routing
  const result = determineRouting(scores);

  // Update session with domain
  const session = getSession();
  if (session) {
    const domainsUsed = session.domains_used || [];
    if (!domainsUsed.includes(result.primary_domain)) {
      domainsUsed.push(result.primary_domain);
      updateSession({ domains_used: domainsUsed });
    }
  }

  // Check if clarification needed
  if (result.confidence < 0.4 && scores.size > 1) {
    console.error(formatClarificationRequest(scores));
    process.exit(2); // Block for clarification
  }

  // Output routing info
  console.log(formatRoutingMessage(result));

  // Output JSON result for programmatic use
  console.log(JSON.stringify(result, null, 2));

  process.exit(0);
}

// Only run main when executed directly, not when imported
// In ESM, check if this file is the entry point via process.argv
const isMainModule = process.argv[1]?.includes('domain-router');

if (isMainModule) {
  main().catch(err => {
    console.error(`Domain router error: ${err}`);
    process.exit(0);
  });
}
