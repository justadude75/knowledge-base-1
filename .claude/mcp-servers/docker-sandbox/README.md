# Docker Sandbox MCP Server

Secure, isolated code execution environments for Claude Agent Dev swarm workers.

## Features

- **Isolated Execution**: Each sandbox runs in a Docker container with:
  - No network access
  - Read-only root filesystem
  - Resource limits (CPU, memory, PIDs)
  - Timeout enforcement
  - Automatic cleanup

- **Multi-Language Support**:
  - Python (python:3.12-slim)
  - Node.js (node:20-alpine)
  - TypeScript (node:20-alpine + tsx)
  - Shell/Bash (alpine:latest)
  - Rust (rust:1.75-slim)

- **Security Constraints**:
  - `--network none` - No network access
  - `--read-only` - Read-only root filesystem
  - `--cap-drop ALL` - Drop all capabilities
  - `--security-opt no-new-privileges` - Prevent privilege escalation
  - Memory and CPU limits
  - PID limits (prevent fork bombs)

## Quick Start

### Using Docker Compose

```bash
cd .claude/mcp-servers/docker-sandbox
docker compose up -d
```

### Using the MCP Server Directly

```bash
npm install
npm run build
npm start
```

## MCP Tools

### create_sandbox
Create a new isolated sandbox environment.

```json
{
  "language": "python",
  "memoryLimit": "512m",
  "timeout": 300
}
```

### execute_code
Execute code in an existing sandbox.

```json
{
  "sandboxId": "uuid-here",
  "code": "print('Hello, World!')",
  "language": "python"
}
```

### write_file
Write a file to the sandbox workspace.

```json
{
  "sandboxId": "uuid-here",
  "path": "script.py",
  "content": "print('Hello')"
}
```

### read_file
Read a file from the sandbox workspace.

```json
{
  "sandboxId": "uuid-here",
  "path": "output.txt"
}
```

### destroy_sandbox
Destroy a sandbox and clean up resources.

```json
{
  "sandboxId": "uuid-here"
}
```

### list_sandboxes
List all active sandboxes.

## Integration with Swarm Executor

```typescript
import {
  createSandbox,
  executeInSandbox,
  destroySandbox,
} from '../lib/sandbox-executor';

// Create a sandbox for a worker
const session = await createSandbox({
  language: 'python',
  workerId: 'worker-123',
  memoryLimit: '512m',
});

// Execute code
const result = await executeInSandbox(
  session.sandboxId,
  'print(2 + 2)',
  'python'
);

console.log(result.stdout); // "4\n"

// Cleanup
await destroySandbox(session.sandboxId);
```

## Security Model

```
┌─────────────────────────────────────────────────────────┐
│                      HOST SYSTEM                         │
├─────────────────────────────────────────────────────────┤
│  ┌─────────────────────────────────────────────────┐    │
│  │              SANDBOX CONTAINER                   │    │
│  │                                                  │    │
│  │  Security Constraints:                          │    │
│  │  ├── Network: DISABLED                          │    │
│  │  ├── Filesystem: READ-ONLY (except /workspace)  │    │
│  │  ├── Capabilities: NONE                         │    │
│  │  ├── Memory: Limited (default 512MB)            │    │
│  │  ├── CPU: Limited (default 1 core)              │    │
│  │  ├── PIDs: Limited (default 50)                 │    │
│  │  └── Timeout: Enforced (default 300s)           │    │
│  │                                                  │    │
│  │  ┌────────────────────────────────────────┐    │    │
│  │  │           /workspace (rw)               │    │    │
│  │  │  - User code and files                  │    │    │
│  │  │  - Cleaned up on destroy                │    │    │
│  │  └────────────────────────────────────────┘    │    │
│  │                                                  │    │
│  │  ┌────────────────────────────────────────┐    │    │
│  │  │           /tmp (tmpfs, 64MB)            │    │    │
│  │  │  - Temporary files                      │    │    │
│  │  │  - noexec, nosuid                       │    │    │
│  │  └────────────────────────────────────────┘    │    │
│  └─────────────────────────────────────────────────┘    │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `SANDBOX_MEMORY_LIMIT` | `512m` | Default memory limit |
| `SANDBOX_CPU_LIMIT` | `1` | Default CPU cores |
| `SANDBOX_TIMEOUT` | `300` | Default timeout (seconds) |
| `SANDBOX_NETWORK_DISABLED` | `true` | Disable networking |
| `WORKSPACE_BASE` | `/tmp/sandboxes` | Workspace directory |

## Troubleshooting

### Docker Not Found
Ensure Docker is installed and the Docker socket is accessible.

### Permission Denied
The MCP server needs access to `/var/run/docker.sock`.

### Container Cleanup
If sandboxes aren't cleaned up properly:
```bash
docker ps -a --filter "name=sandbox-" -q | xargs docker rm -f
```
