# Vector Memory MCP Server

Semantic memory infrastructure for Claude Agent Dev using Qdrant vector database.

## Features

- **Semantic Storage**: Store decisions, patterns, learnings, and errors with embeddings
- **Context Retrieval**: Find relevant past context for new tasks
- **RAG Pipeline**: Augment agent prompts with retrieved knowledge
- **Learning Loop**: Record outcomes to improve future decisions

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     SEMANTIC MEMORY SYSTEM                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    SWARM WORKERS                         │    │
│  │                                                          │    │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐              │    │
│  │  │ Worker A │  │ Worker B │  │ Worker C │              │    │
│  │  └────┬─────┘  └────┬─────┘  └────┬─────┘              │    │
│  │       │             │             │                     │    │
│  │       └─────────────┼─────────────┘                     │    │
│  │                     ▼                                   │    │
│  │  ┌─────────────────────────────────────────────────┐   │    │
│  │  │           SEMANTIC MEMORY LIBRARY                │   │    │
│  │  │                                                  │   │    │
│  │  │  store()     - Save to memory                    │   │    │
│  │  │  search()    - Find relevant context             │   │    │
│  │  │  getTaskContext() - RAG for task prompts         │   │    │
│  │  └───────────────────────┬─────────────────────────┘   │    │
│  │                          │                              │    │
│  └──────────────────────────┼──────────────────────────────┘    │
│                             ▼                                    │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    QDRANT MCP SERVER                     │    │
│  │                                                          │    │
│  │  ┌──────────────┐  ┌──────────────┐                     │    │
│  │  │  store tool  │  │  find tool   │                     │    │
│  │  │              │  │              │                     │    │
│  │  │  Embed +     │  │  Embed +     │                     │    │
│  │  │  Insert      │  │  Search      │                     │    │
│  │  └──────────────┘  └──────────────┘                     │    │
│  │                          │                               │    │
│  └──────────────────────────┼───────────────────────────────┘    │
│                             ▼                                    │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    QDRANT DATABASE                       │    │
│  │                                                          │    │
│  │  Collection: claude-memory                               │    │
│  │  Vector Size: 384 (all-MiniLM-L6-v2)                    │    │
│  │  Distance: Cosine                                        │    │
│  │                                                          │    │
│  │  Categories:                                             │    │
│  │  ├── decision   - Past decisions and outcomes           │    │
│  │  ├── pattern    - Code patterns and solutions           │    │
│  │  ├── learning   - Lessons learned                       │    │
│  │  ├── context    - Project/task context                  │    │
│  │  ├── error      - Error patterns and fixes              │    │
│  │  ├── preference - User preferences                      │    │
│  │  └── tool_usage - Tool usage patterns                   │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

## Quick Start

### Start Infrastructure

```bash
cd .claude/mcp-servers/vector-memory
docker compose up -d
```

### Verify Qdrant

```bash
curl http://localhost:6333/health
# Should return: {"status":"ok"}
```

### Use in Claude Code

Add to your MCP configuration:

```bash
claude mcp add semantic-memory \
  -e QDRANT_URL="http://localhost:6333" \
  -e COLLECTION_NAME="claude-memory" \
  -e EMBEDDING_MODEL="sentence-transformers/all-MiniLM-L6-v2" \
  -- uvx mcp-server-qdrant
```

## Library Usage

```typescript
import {
  initializeMemory,
  store,
  search,
  recordDecision,
  getTaskContext,
  formatContextForPrompt,
} from '../lib/semantic-memory';

// Initialize
await initializeMemory();

// Store a decision
await recordDecision(
  'Used React Query for data fetching',
  'Building a dashboard with real-time updates',
  'success',
  'React Query handles caching and refetching automatically'
);

// Store a code pattern
await recordPattern(
  'Retry with exponential backoff',
  'Handles transient failures in API calls',
  `async function retry(fn, maxRetries = 3) {
    for (let i = 0; i < maxRetries; i++) {
      try { return await fn(); }
      catch (e) { await sleep(Math.pow(2, i) * 1000); }
    }
  }`,
  'typescript',
  ['error-handling', 'resilience']
);

// Store an error fix
await recordError(
  'CORS error when calling API',
  'Add proxy configuration in vite.config.ts',
  'Local development with Vite',
  ['cors', 'vite', 'proxy']
);

// Get context for a new task
const context = await getTaskContext('Build a dashboard with API integration');

// Format for prompt
const promptContext = formatContextForPrompt(context);
console.log(promptContext);
```

## Memory Categories

| Category | Purpose | Example |
|----------|---------|---------|
| `decision` | Record choices and outcomes | "Used PostgreSQL over MongoDB for relational data" |
| `pattern` | Reusable code solutions | Retry logic, error boundaries, auth flows |
| `learning` | Lessons from execution | "TypeScript strict mode catches more bugs early" |
| `context` | Project-specific context | Architecture decisions, constraints |
| `error` | Error patterns and fixes | "Module not found" → install dependency |
| `preference` | User preferences | Coding style, tool choices |
| `tool_usage` | How tools were used | Effective Bash patterns, MCP tool combos |

## RAG Pipeline

The `getTaskContext()` function retrieves relevant context from all categories:

```typescript
const context = await getTaskContext('Implement user authentication');
// Returns:
// {
//   decisions: [...past auth decisions...],
//   patterns: [...auth code patterns...],
//   learnings: [...auth-related lessons...],
//   errors: [...auth error fixes...]
// }
```

This context can be injected into worker prompts to improve decision quality.

## API Reference

### Core Functions

| Function | Description |
|----------|-------------|
| `initializeMemory()` | Initialize Qdrant collection |
| `store(content, options)` | Store with category and metadata |
| `search(query, options)` | Semantic search |
| `getById(id)` | Get specific memory |
| `deleteById(id)` | Delete memory |

### Specialized Recording

| Function | Description |
|----------|-------------|
| `recordDecision()` | Store decision + outcome |
| `recordPattern()` | Store code pattern |
| `recordLearning()` | Store lesson learned |
| `recordError()` | Store error + fix |

### Retrieval

| Function | Description |
|----------|-------------|
| `findSimilarDecisions()` | Find past decisions |
| `findPatterns()` | Find code patterns |
| `findErrorFixes()` | Find error solutions |
| `getTaskContext()` | Full RAG context |

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `QDRANT_URL` | `http://localhost:6333` | Qdrant server URL |
| `QDRANT_COLLECTION` | `claude-memory` | Collection name |

### Qdrant Settings

See `config/qdrant.yaml` for:
- HNSW index parameters
- Optimizer settings
- Storage configuration

## Persistence

- **Qdrant**: Vector storage in Docker volume `qdrant-storage`
- **Local Backup**: JSON files in `.claude/state/memory/`

## Integration with Swarm

Workers can use semantic memory to:
1. **Before task**: Retrieve relevant context
2. **During task**: Look up error fixes
3. **After task**: Record decisions and learnings

```typescript
// In swarm-executor.ts
import { getTaskContext, formatContextForPrompt, recordDecision } from './lib/semantic-memory';

// Before spawning worker
const context = await getTaskContext(task.description);
const contextPrompt = formatContextForPrompt(context);

// Augment worker prompt
const augmentedPrompt = `
${contextPrompt}

## Task
${task.description}
`;

// After worker completes
await recordDecision(
  worker.approach,
  task.description,
  worker.success ? 'success' : 'failure',
  worker.learnings
);
```
