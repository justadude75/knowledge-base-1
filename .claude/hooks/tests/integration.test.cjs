/**
 * Integration Tests for Meta-Orchestrator System
 * Run with: node tests/integration.test.cjs
 */

const fs = require('fs');
const path = require('path');

const DIST_DIR = path.join(__dirname, '..', 'dist');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (error) {
    console.log(`  ✗ ${name}`);
    console.log(`    Error: ${error.message}`);
    failed++;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Test Suite 1: Blackboard Communication
console.log('\n[TEST SUITE] Blackboard Communication');
(async () => {
  const bb = require(path.join(DIST_DIR, 'lib', 'blackboard.js'));

  const testKey1 = 'test_unit_' + Date.now() + '_1';
  const testKey2 = 'test_unit_' + Date.now() + '_2';
  const testKey3 = 'test_unit_' + Date.now() + '_3';
  const testTag = 'testtag_' + Date.now();

  test('post and query entries', () => {
    bb.post(testKey1, { data: 'test1' }, 'source1', [testTag, 'tag2']);
    bb.post(testKey2, { data: 'test2' }, 'source2', [testTag]);
    bb.post(testKey3, { data: 'test3' }, 'source3', ['tag2']);

    const tagEntries = bb.query({ tags: [testTag] });
    assert(tagEntries.length === 2, `Expected 2 entries with ${testTag}, got ${tagEntries.length}`);
  });

  test('read specific entry', () => {
    const entry = bb.read(testKey1);
    assert(entry !== null, 'Should find entry');
    assert(entry.value?.data === 'test1', 'Should have correct data');
  });

  test('has function works', () => {
    assert(bb.has(testKey1), 'Should find test entry');
    assert(!bb.has('nonexistent_' + Date.now()), 'Should not find nonexistent');
  });

  // Test Suite 2: Behavior Modifier
  console.log('\n[TEST SUITE] Behavior Modifier');
  const bm = require(path.join(DIST_DIR, 'lib', 'behavior-modifier.js'));

  test('getRules returns default rules', () => {
    const rules = bm.getRules();
    assert(rules.length >= 5, `Expected at least 5 default rules, got ${rules.length}`);
    assert(rules[0].condition?.type, 'First rule should have condition.type');
  });

  test('applyBehaviorRules returns modification object', () => {
    const mod = bm.applyBehaviorRules({ prompt: 'test prompt', complexity: 0.5 });
    assert(typeof mod === 'object', 'Should return object');
    assert('applied_rules' in mod, 'Should have applied_rules property');
    assert(Array.isArray(mod.applied_rules), 'applied_rules should be array');
  });

  test('applyBehaviorRules matches keyword rules', () => {
    const mod = bm.applyBehaviorRules({
      prompt: 'synthesize all findings from the analysis',
      complexity: 0.8
    });
    // Should match 'default_opus_synthesis' rule due to 'synthesize' keyword
    const matched = mod.applied_rules.length > 0 || mod.model_override === 'opus';
    assert(matched, 'Should match synthesis keyword rule');
  });

  test('addRule creates new rule with correct format', () => {
    const initialCount = bm.getRules().length;
    bm.addRule({
      rule_id: 'test-rule-' + Date.now(),
      created_at: new Date().toISOString(),
      source: 'test',
      description: 'Test rule',
      condition: { type: 'keyword', keywords: ['zzzuniquetestword'] },
      action: { type: 'model_override', model: 'haiku' },
      priority: 1,
      enabled: true,
      applied_count: 0,
      success_rate: 1.0
    });
    const newCount = bm.getRules().length;
    assert(newCount > initialCount, 'Should have added new rule');
  });

  // Test Suite 3: Swarm Coordinator
  console.log('\n[TEST SUITE] Swarm Coordinator');
  const sc = require(path.join(DIST_DIR, 'lib', 'swarm-coordinator.js'));

  test('createSwarmCoordinator returns coordinator', () => {
    const coordinator = sc.createSwarmCoordinator();
    assert(coordinator !== null, 'Should create coordinator');
    assert(typeof coordinator.config === 'object', 'Should have config property');
  });

  test('coordinator config has synthesis_model', () => {
    const coordinator = sc.createSwarmCoordinator({ synthesis_model: 'opus' });
    assert(coordinator.config.synthesis_model === 'opus', `Expected opus, got ${coordinator.config.synthesis_model}`);
  });

  test('coordinator config has aggressive_compression', () => {
    const coordinator = sc.createSwarmCoordinator({ aggressive_compression: true, max_output_chars: 150 });
    assert(coordinator.config.aggressive_compression === true, 'Should have aggressive compression');
    assert(coordinator.config.max_output_chars === 150, `Expected 150, got ${coordinator.config.max_output_chars}`);
  });

  // Test Suite 4: MCP Manager
  console.log('\n[TEST SUITE] MCP Manager');
  const mcp = require(path.join(DIST_DIR, 'lib', 'mcp-manager.js'));

  test('getMCPManager returns singleton', () => {
    const manager1 = mcp.getMCPManager();
    const manager2 = mcp.getMCPManager();
    assert(manager1 === manager2, 'Should return same instance');
  });

  test('getMCPManager has required methods', () => {
    const manager = mcp.getMCPManager();
    assert(typeof manager.recordTokenUsage === 'function', 'Should have recordTokenUsage');
    assert(typeof manager.getServerStatus === 'function', 'Should have getServerStatus');
    assert(typeof manager.getTotalCost === 'function', 'Should have getTotalCost');
  });

  test('getTotalCost returns number', () => {
    const manager = mcp.getMCPManager();
    const cost = manager.getTotalCost();
    assert(typeof cost === 'number', 'Cost should be a number');
    assert(cost >= 0, 'Cost should be non-negative');
  });

  // Test Suite 5: Output Compressor
  console.log('\n[TEST SUITE] Output Compressor');
  const oc = require(path.join(DIST_DIR, 'lib', 'output-compressor.js'));

  test('compressAndStore returns CompressedOutput object', () => {
    const taskId = 'test-task-' + Date.now();
    const longOutput = 'Finding: Important discovery about the codebase\n' + 'A'.repeat(1000);
    const result = oc.compressAndStore(taskId, 'test-unit', longOutput, ['file.ts'], {
      max_summary_length: 100,
      max_findings: 3
    });
    assert(typeof result === 'object', 'Should return object');
    assert(typeof result.summary === 'string', 'Should have summary');
    assert(Array.isArray(result.key_findings), 'Should have key_findings array');
    assert(result.compression_ratio > 1, 'Should achieve compression');
  });

  test('readFullOutput returns original', () => {
    const taskId = 'retrieve-test-' + Date.now();
    const original = 'Test output for retrieval ' + Date.now();
    const result = oc.compressAndStore(taskId, 'unit1', original, [], {});
    // readFullOutput takes the full_output_path from compress result
    const retrieved = oc.readFullOutput(result.full_output_path);
    assert(retrieved === original, 'Should retrieve original output');
  });

  test('formatForContext returns string', () => {
    const text = 'This is a test string that should be compressed when it is too long. '.repeat(10);
    const compressed = oc.compress(text, []);
    const formatted = oc.formatForContext(compressed);
    assert(typeof formatted === 'string', 'Should return string');
    assert(formatted.length < text.length, 'Should be shorter than original');
  });

  // Test Suite 6: Hook Files Exist
  // Note: These modules cannot be required in tests as they read from stdin on import
  console.log('\n[TEST SUITE] Hook Files');

  test('domain-router.js exists', () => {
    const drPath = path.join(DIST_DIR, 'domain-router.js');
    assert(fs.existsSync(drPath), 'domain-router.js should exist');
    // Check file has content
    const content = fs.readFileSync(drPath, 'utf-8');
    assert(content.length > 100, 'Should have substantial content');
    assert(content.includes('route'), 'Should contain route logic');
  });

  test('adaptive-router.js exists', () => {
    const arPath = path.join(DIST_DIR, 'adaptive-router.js');
    assert(fs.existsSync(arPath), 'adaptive-router.js should exist');
    const content = fs.readFileSync(arPath, 'utf-8');
    assert(content.includes('behavior-modifier'), 'Should integrate behavior modifier');
  });

  test('swarm-executor.js exists', () => {
    const sePath = path.join(DIST_DIR, 'swarm-executor.js');
    assert(fs.existsSync(sePath), 'swarm-executor.js should exist');
    const content = fs.readFileSync(sePath, 'utf-8');
    assert(content.includes('blackboard'), 'Should use blackboard');
  });

  // Summary
  console.log('\n========================================');
  console.log(`  Results: ${passed} passed, ${failed} failed`);
  console.log('========================================\n');

  process.exit(failed > 0 ? 1 : 0);
})();
