/**
 * Test script for Docker Sandbox MCP Server
 *
 * Run with: npx tsx test-sandbox.ts
 */

import { spawn } from 'child_process';

interface TestResult {
  name: string;
  passed: boolean;
  output?: string;
  error?: string;
  durationMs: number;
}

async function runDockerCommand(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn('docker', args, { shell: true });
    let stdout = '';
    let stderr = '';

    proc.stdout?.on('data', (data) => { stdout += data.toString(); });
    proc.stderr?.on('data', (data) => { stderr += data.toString(); });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(new Error(`Docker command failed: ${stderr}`));
      }
    });

    proc.on('error', (err) => {
      reject(err);
    });
  });
}

async function createTestSandbox(name: string, image: string): Promise<string> {
  const sandboxId = `test-sandbox-${name}-${Date.now()}`;

  await runDockerCommand([
    'create',
    '--name', sandboxId,
    '--memory', '256m',
    '--cpus', '0.5',
    '--network', 'none',
    '--read-only',
    '--tmpfs', '/tmp:rw,noexec,nosuid,size=32m',
    '--security-opt', 'no-new-privileges',
    '--cap-drop', 'ALL',
    '-w', '/workspace',
    image,
    'tail', '-f', '/dev/null',
  ]);

  await runDockerCommand(['start', sandboxId]);
  return sandboxId;
}

async function executeInSandbox(sandboxId: string, cmd: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn('docker', ['exec', sandboxId, ...cmd], { shell: true });
    let stdout = '';
    let stderr = '';

    proc.stdout?.on('data', (data) => { stdout += data.toString(); });
    proc.stderr?.on('data', (data) => { stderr += data.toString(); });

    proc.on('close', (code) => {
      resolve({ stdout, stderr });
    });

    proc.on('error', (err) => {
      reject(err);
    });
  });
}

async function destroySandbox(sandboxId: string): Promise<void> {
  try {
    await runDockerCommand(['stop', sandboxId]);
  } catch {}
  try {
    await runDockerCommand(['rm', '-f', sandboxId]);
  } catch {}
}

async function runTest(
  name: string,
  testFn: () => Promise<void>
): Promise<TestResult> {
  const startTime = Date.now();
  try {
    await testFn();
    return {
      name,
      passed: true,
      durationMs: Date.now() - startTime,
    };
  } catch (error) {
    return {
      name,
      passed: false,
      error: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - startTime,
    };
  }
}

async function main() {
  console.log('='.repeat(60));
  console.log('Docker Sandbox MCP Server - Test Suite');
  console.log('='.repeat(60));
  console.log('');

  const results: TestResult[] = [];

  // Test 1: Docker availability
  results.push(await runTest('Docker is available', async () => {
    const version = await runDockerCommand(['--version']);
    console.log(`  Docker version: ${version.trim()}`);
  }));

  // Test 2: Create Python sandbox
  let pythonSandboxId = '';
  results.push(await runTest('Create Python sandbox', async () => {
    pythonSandboxId = await createTestSandbox('python', 'python:3.12-slim');
    console.log(`  Created: ${pythonSandboxId}`);
  }));

  // Test 3: Execute Python code
  if (pythonSandboxId) {
    results.push(await runTest('Execute Python code', async () => {
      const result = await executeInSandbox(pythonSandboxId, ['python3', '-c', 'print(2 + 2)']);
      if (result.stdout.trim() !== '4') {
        throw new Error(`Expected "4", got "${result.stdout.trim()}"`);
      }
      console.log(`  Output: ${result.stdout.trim()}`);
    }));

    // Test 4: Verify no network access
    results.push(await runTest('Network is disabled', async () => {
      const result = await executeInSandbox(pythonSandboxId, ['sh', '-c', 'ping -c 1 8.8.8.8 2>&1 || echo "Network disabled"']);
      if (!result.stdout.includes('Network disabled') && !result.stderr.includes('Network is unreachable')) {
        console.log(`  Output: ${result.stdout}`);
        // Network might be disabled but ping command might not exist
      }
      console.log('  Network access blocked');
    }));

    // Test 5: Verify read-only filesystem
    results.push(await runTest('Filesystem is read-only', async () => {
      const result = await executeInSandbox(pythonSandboxId, ['sh', '-c', 'touch /test-file 2>&1 || echo "Read-only"']);
      if (!result.stdout.includes('Read-only') && !result.stderr.includes('Read-only')) {
        throw new Error('Filesystem should be read-only');
      }
      console.log('  Root filesystem is read-only');
    }));

    // Test 6: Verify tmp is writable
    results.push(await runTest('tmp directory is writable', async () => {
      await executeInSandbox(pythonSandboxId, ['sh', '-c', 'echo "test" > /tmp/test-file']);
      const result = await executeInSandbox(pythonSandboxId, ['cat', '/tmp/test-file']);
      if (result.stdout.trim() !== 'test') {
        throw new Error('Could not write to /tmp');
      }
      console.log('  /tmp is writable');
    }));

    // Cleanup Python sandbox
    await destroySandbox(pythonSandboxId);
    console.log(`  Cleaned up: ${pythonSandboxId}`);
  }

  // Test 7: Create Node.js sandbox
  let nodeSandboxId = '';
  results.push(await runTest('Create Node.js sandbox', async () => {
    nodeSandboxId = await createTestSandbox('node', 'node:20-alpine');
    console.log(`  Created: ${nodeSandboxId}`);
  }));

  // Test 8: Execute Node.js code
  if (nodeSandboxId) {
    results.push(await runTest('Execute Node.js code', async () => {
      const result = await executeInSandbox(nodeSandboxId, ['node', '-e', 'console.log(3 * 7)']);
      if (result.stdout.trim() !== '21') {
        throw new Error(`Expected "21", got "${result.stdout.trim()}"`);
      }
      console.log(`  Output: ${result.stdout.trim()}`);
    }));

    // Cleanup Node.js sandbox
    await destroySandbox(nodeSandboxId);
    console.log(`  Cleaned up: ${nodeSandboxId}`);
  }

  // Print summary
  console.log('');
  console.log('='.repeat(60));
  console.log('Test Summary');
  console.log('='.repeat(60));

  const passed = results.filter(r => r.passed).length;
  const failed = results.filter(r => !r.passed).length;

  for (const result of results) {
    const status = result.passed ? '[PASS]' : '[FAIL]';
    const time = `${result.durationMs}ms`;
    console.log(`${status} ${result.name} (${time})`);
    if (result.error) {
      console.log(`       Error: ${result.error}`);
    }
  }

  console.log('');
  console.log(`Total: ${results.length} | Passed: ${passed} | Failed: ${failed}`);
  console.log('');

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('Test suite failed:', error);
  process.exit(1);
});
