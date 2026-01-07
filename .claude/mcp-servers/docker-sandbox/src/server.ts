/**
 * Docker Sandbox MCP Server
 *
 * Provides secure, isolated code execution environments for Claude Agent Dev swarm workers.
 * Each sandbox runs in a Docker container with:
 * - No network access
 * - Read-only root filesystem
 * - Resource limits (CPU, memory, PIDs)
 * - Timeout enforcement
 * - Automatic cleanup
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import Docker from 'dockerode';
import { v4 as uuidv4 } from 'uuid';
import * as fs from 'fs/promises';
import * as path from 'path';

// Types
interface SandboxConfig {
  image: string;
  memoryLimit: string;
  cpuLimit: number;
  timeout: number;
  networkDisabled: boolean;
  readOnlyRootfs: boolean;
  workDir: string;
}

interface Sandbox {
  id: string;
  containerId: string;
  config: SandboxConfig;
  createdAt: Date;
  status: 'running' | 'stopped' | 'error';
  workspacePath: string;
}

interface ExecutionResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

// Default configurations
const DEFAULT_CONFIG: SandboxConfig = {
  image: 'python:3.12-slim',
  memoryLimit: process.env.SANDBOX_MEMORY_LIMIT || '512m',
  cpuLimit: parseInt(process.env.SANDBOX_CPU_LIMIT || '1'),
  timeout: parseInt(process.env.SANDBOX_TIMEOUT || '300'),
  networkDisabled: process.env.SANDBOX_NETWORK_DISABLED !== 'false',
  readOnlyRootfs: true,
  workDir: '/workspace',
};

const SUPPORTED_IMAGES: Record<string, string> = {
  python: 'python:3.12-slim',
  node: 'node:20-alpine',
  typescript: 'node:20-alpine',
  shell: 'alpine:latest',
  rust: 'rust:1.75-slim',
};

// Sandbox Manager
class SandboxManager {
  private docker: Docker;
  private sandboxes: Map<string, Sandbox> = new Map();
  private workspaceBase: string;

  constructor() {
    this.docker = new Docker();
    this.workspaceBase = process.env.WORKSPACE_BASE || '/tmp/sandboxes';
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.workspaceBase, { recursive: true });
    console.error('[SandboxManager] Initialized with workspace:', this.workspaceBase);
  }

  async createSandbox(config: Partial<SandboxConfig> = {}): Promise<Sandbox> {
    const sandboxId = uuidv4();
    const fullConfig: SandboxConfig = { ...DEFAULT_CONFIG, ...config };
    const workspacePath = path.join(this.workspaceBase, sandboxId);

    await fs.mkdir(workspacePath, { recursive: true });

    // Create container with security constraints
    const container = await this.docker.createContainer({
      Image: fullConfig.image,
      Cmd: ['tail', '-f', '/dev/null'], // Keep container running
      WorkingDir: fullConfig.workDir,
      HostConfig: {
        Memory: this.parseMemory(fullConfig.memoryLimit),
        NanoCpus: fullConfig.cpuLimit * 1e9,
        PidsLimit: 50,
        NetworkMode: fullConfig.networkDisabled ? 'none' : 'bridge',
        ReadonlyRootfs: fullConfig.readOnlyRootfs,
        SecurityOpt: ['no-new-privileges'],
        CapDrop: ['ALL'],
        Binds: [
          `${workspacePath}:${fullConfig.workDir}:rw`,
        ],
        Tmpfs: {
          '/tmp': 'rw,noexec,nosuid,size=64m',
        },
      },
      Labels: {
        'claude-agent-dev': 'sandbox',
        'sandbox-id': sandboxId,
      },
    });

    await container.start();

    const sandbox: Sandbox = {
      id: sandboxId,
      containerId: container.id,
      config: fullConfig,
      createdAt: new Date(),
      status: 'running',
      workspacePath,
    };

    this.sandboxes.set(sandboxId, sandbox);
    console.error(`[SandboxManager] Created sandbox: ${sandboxId}`);

    return sandbox;
  }

  async executeInSandbox(
    sandboxId: string,
    command: string,
    language: string = 'shell'
  ): Promise<ExecutionResult> {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) {
      throw new Error(`Sandbox not found: ${sandboxId}`);
    }

    const container = this.docker.getContainer(sandbox.containerId);
    const startTime = Date.now();

    // Build execution command based on language
    const execCmd = this.buildExecCommand(command, language);

    try {
      const exec = await container.exec({
        Cmd: ['sh', '-c', execCmd],
        AttachStdout: true,
        AttachStderr: true,
        WorkingDir: sandbox.config.workDir,
      });

      const stream = await exec.start({ hijack: true, stdin: false });

      // Collect output with timeout
      const result = await this.collectOutput(stream, sandbox.config.timeout * 1000);
      const durationMs = Date.now() - startTime;

      const inspectResult = await exec.inspect();

      return {
        exitCode: inspectResult.ExitCode ?? -1,
        stdout: result.stdout,
        stderr: result.stderr,
        durationMs,
        timedOut: result.timedOut,
      };
    } catch (error) {
      const durationMs = Date.now() - startTime;
      return {
        exitCode: -1,
        stdout: '',
        stderr: error instanceof Error ? error.message : String(error),
        durationMs,
        timedOut: false,
      };
    }
  }

  async writeFile(sandboxId: string, filePath: string, content: string): Promise<void> {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) {
      throw new Error(`Sandbox not found: ${sandboxId}`);
    }

    const fullPath = path.join(sandbox.workspacePath, filePath);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, content, 'utf-8');
  }

  async readFile(sandboxId: string, filePath: string): Promise<string> {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) {
      throw new Error(`Sandbox not found: ${sandboxId}`);
    }

    const fullPath = path.join(sandbox.workspacePath, filePath);
    return await fs.readFile(fullPath, 'utf-8');
  }

  async destroySandbox(sandboxId: string): Promise<void> {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) {
      return; // Already destroyed
    }

    try {
      const container = this.docker.getContainer(sandbox.containerId);
      await container.stop({ t: 5 });
      await container.remove({ force: true });
    } catch (error) {
      console.error(`[SandboxManager] Error stopping container: ${error}`);
    }

    // Cleanup workspace
    try {
      await fs.rm(sandbox.workspacePath, { recursive: true, force: true });
    } catch (error) {
      console.error(`[SandboxManager] Error cleaning workspace: ${error}`);
    }

    this.sandboxes.delete(sandboxId);
    console.error(`[SandboxManager] Destroyed sandbox: ${sandboxId}`);
  }

  async listSandboxes(): Promise<Sandbox[]> {
    return Array.from(this.sandboxes.values());
  }

  async cleanup(): Promise<void> {
    for (const [id] of this.sandboxes) {
      await this.destroySandbox(id);
    }
  }

  private parseMemory(mem: string): number {
    const match = mem.match(/^(\d+)(m|g|k)?$/i);
    if (!match) return 512 * 1024 * 1024; // Default 512MB

    const value = parseInt(match[1]);
    const unit = (match[2] || 'm').toLowerCase();

    switch (unit) {
      case 'k': return value * 1024;
      case 'm': return value * 1024 * 1024;
      case 'g': return value * 1024 * 1024 * 1024;
      default: return value;
    }
  }

  private buildExecCommand(command: string, language: string): string {
    switch (language) {
      case 'python':
        return `python3 -c ${JSON.stringify(command)}`;
      case 'node':
      case 'javascript':
        return `node -e ${JSON.stringify(command)}`;
      case 'typescript':
        return `npx tsx -e ${JSON.stringify(command)}`;
      case 'shell':
      case 'bash':
      default:
        return command;
    }
  }

  private async collectOutput(
    stream: NodeJS.ReadableStream,
    timeout: number
  ): Promise<{ stdout: string; stderr: string; timedOut: boolean }> {
    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        stream.destroy();
        resolve({ stdout, stderr, timedOut });
      }, timeout);

      stream.on('data', (chunk: Buffer) => {
        // Docker stream format: first 8 bytes are header
        const header = chunk.slice(0, 8);
        const streamType = header[0]; // 1 = stdout, 2 = stderr
        const data = chunk.slice(8).toString();

        if (streamType === 1) {
          stdout += data;
        } else if (streamType === 2) {
          stderr += data;
        }
      });

      stream.on('end', () => {
        clearTimeout(timer);
        if (!timedOut) {
          resolve({ stdout, stderr, timedOut });
        }
      });

      stream.on('error', (err) => {
        clearTimeout(timer);
        stderr += err.message;
        resolve({ stdout, stderr, timedOut });
      });
    });
  }
}

// MCP Server
async function main() {
  const sandboxManager = new SandboxManager();
  await sandboxManager.initialize();

  const server = new Server(
    {
      name: 'docker-sandbox',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    }
  );

  // List available tools
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'create_sandbox',
        description: 'Create a new isolated sandbox environment for code execution',
        inputSchema: {
          type: 'object',
          properties: {
            language: {
              type: 'string',
              enum: ['python', 'node', 'typescript', 'shell', 'rust'],
              description: 'Programming language/runtime for the sandbox',
            },
            memoryLimit: {
              type: 'string',
              description: 'Memory limit (e.g., "512m", "1g")',
              default: '512m',
            },
            timeout: {
              type: 'number',
              description: 'Execution timeout in seconds',
              default: 300,
            },
          },
        },
      },
      {
        name: 'execute_code',
        description: 'Execute code in an existing sandbox',
        inputSchema: {
          type: 'object',
          properties: {
            sandboxId: {
              type: 'string',
              description: 'ID of the sandbox to execute in',
            },
            code: {
              type: 'string',
              description: 'Code to execute',
            },
            language: {
              type: 'string',
              enum: ['python', 'node', 'javascript', 'typescript', 'shell', 'bash'],
              description: 'Language of the code',
              default: 'shell',
            },
          },
          required: ['sandboxId', 'code'],
        },
      },
      {
        name: 'write_file',
        description: 'Write a file to the sandbox workspace',
        inputSchema: {
          type: 'object',
          properties: {
            sandboxId: {
              type: 'string',
              description: 'ID of the sandbox',
            },
            path: {
              type: 'string',
              description: 'File path relative to workspace',
            },
            content: {
              type: 'string',
              description: 'File content',
            },
          },
          required: ['sandboxId', 'path', 'content'],
        },
      },
      {
        name: 'read_file',
        description: 'Read a file from the sandbox workspace',
        inputSchema: {
          type: 'object',
          properties: {
            sandboxId: {
              type: 'string',
              description: 'ID of the sandbox',
            },
            path: {
              type: 'string',
              description: 'File path relative to workspace',
            },
          },
          required: ['sandboxId', 'path'],
        },
      },
      {
        name: 'destroy_sandbox',
        description: 'Destroy a sandbox and clean up resources',
        inputSchema: {
          type: 'object',
          properties: {
            sandboxId: {
              type: 'string',
              description: 'ID of the sandbox to destroy',
            },
          },
          required: ['sandboxId'],
        },
      },
      {
        name: 'list_sandboxes',
        description: 'List all active sandboxes',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
    ],
  }));

  // Handle tool calls
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      switch (name) {
        case 'create_sandbox': {
          const language = (args?.language as string) || 'python';
          const image = SUPPORTED_IMAGES[language] || SUPPORTED_IMAGES.python;
          const sandbox = await sandboxManager.createSandbox({
            image,
            memoryLimit: (args?.memoryLimit as string) || '512m',
            timeout: (args?.timeout as number) || 300,
          });
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: true,
                  sandboxId: sandbox.id,
                  language,
                  image: sandbox.config.image,
                  memoryLimit: sandbox.config.memoryLimit,
                  timeout: sandbox.config.timeout,
                  networkDisabled: sandbox.config.networkDisabled,
                }),
              },
            ],
          };
        }

        case 'execute_code': {
          const sandboxId = args?.sandboxId as string;
          const code = args?.code as string;
          const language = (args?.language as string) || 'shell';

          if (!sandboxId || !code) {
            throw new Error('sandboxId and code are required');
          }

          const result = await sandboxManager.executeInSandbox(sandboxId, code, language);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: result.exitCode === 0,
                  exitCode: result.exitCode,
                  stdout: result.stdout,
                  stderr: result.stderr,
                  durationMs: result.durationMs,
                  timedOut: result.timedOut,
                }),
              },
            ],
          };
        }

        case 'write_file': {
          const sandboxId = args?.sandboxId as string;
          const filePath = args?.path as string;
          const content = args?.content as string;

          if (!sandboxId || !filePath || content === undefined) {
            throw new Error('sandboxId, path, and content are required');
          }

          await sandboxManager.writeFile(sandboxId, filePath, content);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: true,
                  message: `File written: ${filePath}`,
                }),
              },
            ],
          };
        }

        case 'read_file': {
          const sandboxId = args?.sandboxId as string;
          const filePath = args?.path as string;

          if (!sandboxId || !filePath) {
            throw new Error('sandboxId and path are required');
          }

          const content = await sandboxManager.readFile(sandboxId, filePath);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: true,
                  path: filePath,
                  content,
                }),
              },
            ],
          };
        }

        case 'destroy_sandbox': {
          const sandboxId = args?.sandboxId as string;

          if (!sandboxId) {
            throw new Error('sandboxId is required');
          }

          await sandboxManager.destroySandbox(sandboxId);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: true,
                  message: `Sandbox destroyed: ${sandboxId}`,
                }),
              },
            ],
          };
        }

        case 'list_sandboxes': {
          const sandboxes = await sandboxManager.listSandboxes();
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: true,
                  sandboxes: sandboxes.map((s) => ({
                    id: s.id,
                    status: s.status,
                    image: s.config.image,
                    createdAt: s.createdAt.toISOString(),
                  })),
                }),
              },
            ],
          };
        }

        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (error) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              success: false,
              error: error instanceof Error ? error.message : String(error),
            }),
          },
        ],
        isError: true,
      };
    }
  });

  // List resources (active sandboxes)
  server.setRequestHandler(ListResourcesRequestSchema, async () => {
    const sandboxes = await sandboxManager.listSandboxes();
    return {
      resources: sandboxes.map((s) => ({
        uri: `sandbox://${s.id}`,
        name: `Sandbox ${s.id.slice(0, 8)}`,
        description: `${s.config.image} - ${s.status}`,
        mimeType: 'application/json',
      })),
    };
  });

  // Read resource (sandbox details)
  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    const uri = request.params.uri;
    const match = uri.match(/^sandbox:\/\/(.+)$/);

    if (!match) {
      throw new Error(`Invalid resource URI: ${uri}`);
    }

    const sandboxId = match[1];
    const sandboxes = await sandboxManager.listSandboxes();
    const sandbox = sandboxes.find((s) => s.id === sandboxId);

    if (!sandbox) {
      throw new Error(`Sandbox not found: ${sandboxId}`);
    }

    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify(sandbox, null, 2),
        },
      ],
    };
  });

  // Cleanup on exit
  process.on('SIGINT', async () => {
    console.error('[SandboxMCP] Shutting down...');
    await sandboxManager.cleanup();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    console.error('[SandboxMCP] Shutting down...');
    await sandboxManager.cleanup();
    process.exit(0);
  });

  // Start server
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[SandboxMCP] Server started');
}

main().catch((error) => {
  console.error('[SandboxMCP] Fatal error:', error);
  process.exit(1);
});
