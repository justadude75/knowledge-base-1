#!/usr/bin/env npx ts-node
/**
 * Observability Monitor CLI
 *
 * Real-time terminal dashboard for monitoring the meta-orchestrator.
 * Watches state files and displays live updates.
 *
 * Usage:
 *   node .claude/hooks/dist/monitor.js
 *   node .claude/hooks/dist/monitor.js --traces
 *   node .claude/hooks/dist/monitor.js --events
 */

import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';

// =============================================================================
// Configuration
// =============================================================================

const STATE_ROOT = path.join(process.cwd(), '.claude', 'orchestrator-state');
const TRACES_DIR = path.join(STATE_ROOT, 'traces');
const EVENTS_DIR = path.join(STATE_ROOT, 'events');
const LOGS_DIR = path.join(process.cwd(), '.claude', 'logs');
const BEHAVIOR_FILE = path.join(process.cwd(), '.claude', 'behavior', 'rules.json');
const CAPABILITIES_FILE = path.join(STATE_ROOT, 'capabilities', 'registry.json');
const BLACKBOARD_DIR = path.join(STATE_ROOT, 'blackboard');

const REFRESH_INTERVAL = 1000; // 1 second

// =============================================================================
// ANSI Colors
// =============================================================================

const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgBlue: '\x1b[44m',
  bgGreen: '\x1b[42m',
  bgRed: '\x1b[41m',
  bgYellow: '\x1b[43m'
};

// =============================================================================
// Types
// =============================================================================

interface MonitorState {
  mode: 'dashboard' | 'traces' | 'events' | 'logs';
  lastUpdate: Date;
  traces: TraceEntry[];
  events: EventEntry[];
  logs: LogEntry[];
  systemHealth: SystemHealth;
}

interface TraceEntry {
  traceId: string;
  spanId: string;
  name: string;
  startTime: string;
  endTime?: string;
  status: string;
  attributes: Record<string, unknown>;
}

interface EventEntry {
  id: string;
  timestamp: string;
  type: string;
  source: string;
  data: Record<string, unknown>;
}

interface LogEntry {
  timestamp: string;
  level: string;
  event: string;
  component: string;
  message?: string;
}

interface SystemHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  activeSession: boolean;
  blackboardEntries: number;
  behaviorRules: number;
  recentTraces: number;
  recentEvents: number;
}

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

function getRecentFiles(dir: string, pattern: RegExp, limit: number = 100): string[] {
  if (!fs.existsSync(dir)) return [];

  try {
    return fs.readdirSync(dir)
      .filter(f => pattern.test(f))
      .map(f => ({ name: f, mtime: fs.statSync(path.join(dir, f)).mtime }))
      .sort((a, b) => b.mtime.getTime() - a.mtime.getTime())
      .slice(0, limit)
      .map(f => f.name);
  } catch {
    return [];
  }
}

function clearScreen(): void {
  process.stdout.write('\x1b[2J\x1b[H');
}

function moveCursor(row: number, col: number): void {
  process.stdout.write(`\x1b[${row};${col}H`);
}

function formatTime(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleTimeString();
  } catch {
    return isoDate;
  }
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + '...';
}

// =============================================================================
// Data Loading
// =============================================================================

function loadTraces(limit: number = 20): TraceEntry[] {
  const date = new Date().toISOString().split('T')[0];
  const traceFile = path.join(TRACES_DIR, `traces-${date}.jsonl`);

  if (!fs.existsSync(traceFile)) return [];

  try {
    const content = fs.readFileSync(traceFile, 'utf-8');
    const lines = content.trim().split('\n').filter(Boolean);

    return lines.slice(-limit).map(line => {
      try {
        return JSON.parse(line) as TraceEntry;
      } catch {
        return null;
      }
    }).filter((e): e is TraceEntry => e !== null);
  } catch {
    return [];
  }
}

function loadEvents(limit: number = 20): EventEntry[] {
  const eventsFile = path.join(EVENTS_DIR, 'stream.jsonl');

  if (!fs.existsSync(eventsFile)) return [];

  try {
    const content = fs.readFileSync(eventsFile, 'utf-8');
    const lines = content.trim().split('\n').filter(Boolean);

    return lines.slice(-limit).map(line => {
      try {
        return JSON.parse(line) as EventEntry;
      } catch {
        return null;
      }
    }).filter((e): e is EventEntry => e !== null);
  } catch {
    return [];
  }
}

function loadLogs(limit: number = 20): LogEntry[] {
  const date = new Date().toISOString().split('T')[0];
  const logFile = path.join(LOGS_DIR, `orchestrator-${date}.log`);

  if (!fs.existsSync(logFile)) return [];

  try {
    const content = fs.readFileSync(logFile, 'utf-8');
    const lines = content.trim().split('\n').filter(Boolean);

    return lines.slice(-limit).map(line => {
      try {
        return JSON.parse(line) as LogEntry;
      } catch {
        return null;
      }
    }).filter((e): e is LogEntry => e !== null);
  } catch {
    return [];
  }
}

function getSystemHealth(): SystemHealth {
  // Check session
  const sessionFile = path.join(STATE_ROOT, 'sessions', 'current.json');
  const activeSession = fs.existsSync(sessionFile);

  // Count blackboard entries
  let blackboardEntries = 0;
  const indexFile = path.join(BLACKBOARD_DIR, 'index.json');
  if (fs.existsSync(indexFile)) {
    try {
      const index = JSON.parse(fs.readFileSync(indexFile, 'utf-8'));
      blackboardEntries = Object.keys(index).length;
    } catch { /* ignore */ }
  }

  // Count behavior rules
  let behaviorRules = 0;
  if (fs.existsSync(BEHAVIOR_FILE)) {
    try {
      const rules = JSON.parse(fs.readFileSync(BEHAVIOR_FILE, 'utf-8'));
      behaviorRules = rules.rules?.length ?? 0;
    } catch { /* ignore */ }
  }

  // Count recent traces and events
  const traces = loadTraces(100);
  const events = loadEvents(100);

  // Determine status
  let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
  if (!activeSession && traces.length === 0) {
    status = 'degraded';
  }

  return {
    status,
    activeSession,
    blackboardEntries,
    behaviorRules,
    recentTraces: traces.length,
    recentEvents: events.length
  };
}

// =============================================================================
// Rendering
// =============================================================================

function renderHeader(state: MonitorState): void {
  const width = process.stdout.columns || 80;
  const title = ' META-ORCHESTRATOR MONITOR ';
  const padding = Math.max(0, Math.floor((width - title.length) / 2));

  console.log(colors.bgBlue + colors.white + colors.bold);
  console.log(' '.repeat(padding) + title + ' '.repeat(width - padding - title.length));
  console.log(colors.reset);

  // Mode tabs
  const modes = ['[D]ashboard', '[T]races', '[E]vents', '[L]ogs'];
  const modeMap: Record<string, number> = { dashboard: 0, traces: 1, events: 2, logs: 3 };
  const activeIdx = modeMap[state.mode];

  let tabs = '  ';
  modes.forEach((m, i) => {
    if (i === activeIdx) {
      tabs += colors.bgGreen + colors.white + ` ${m} ` + colors.reset + ' ';
    } else {
      tabs += colors.dim + m + colors.reset + ' ';
    }
  });
  console.log(tabs);
  console.log();
}

function renderDashboard(state: MonitorState): void {
  const { systemHealth } = state;
  const width = process.stdout.columns || 80;

  // Status box
  const statusColor = systemHealth.status === 'healthy' ? colors.green :
    systemHealth.status === 'degraded' ? colors.yellow : colors.red;

  console.log(colors.bold + '┌─ System Status ' + '─'.repeat(Math.max(0, width - 18)) + '┐' + colors.reset);
  console.log(`│ ${statusColor}${colors.bold}${systemHealth.status.toUpperCase().padEnd(12)}${colors.reset} │ Session: ${systemHealth.activeSession ? colors.green + 'Active' : colors.dim + 'Inactive'}${colors.reset}`);
  console.log(`│ Traces: ${String(systemHealth.recentTraces).padEnd(6)} │ Events: ${String(systemHealth.recentEvents).padEnd(6)} │ Blackboard: ${String(systemHealth.blackboardEntries).padEnd(4)} │ Rules: ${systemHealth.behaviorRules}`);
  console.log(colors.bold + '└' + '─'.repeat(Math.max(0, width - 2)) + '┘' + colors.reset);
  console.log();

  // Recent activity
  console.log(colors.bold + '┌─ Recent Traces ' + '─'.repeat(Math.max(0, width - 18)) + '┐' + colors.reset);

  const traces = state.traces.slice(-8);
  if (traces.length === 0) {
    console.log('│ ' + colors.dim + 'No traces yet' + colors.reset);
  } else {
    for (const trace of traces) {
      const statusIcon = trace.status === 'ok' ? colors.green + '✓' :
        trace.status === 'error' ? colors.red + '✗' : colors.yellow + '○';
      const time = formatTime(trace.startTime);
      const name = truncate(trace.name, 40);
      console.log(`│ ${statusIcon}${colors.reset} ${colors.dim}${time}${colors.reset} ${name}`);
    }
  }
  console.log(colors.bold + '└' + '─'.repeat(Math.max(0, width - 2)) + '┘' + colors.reset);
  console.log();

  // Recent events
  console.log(colors.bold + '┌─ Recent Events ' + '─'.repeat(Math.max(0, width - 18)) + '┐' + colors.reset);

  const events = state.events.slice(-8);
  if (events.length === 0) {
    console.log('│ ' + colors.dim + 'No events yet' + colors.reset);
  } else {
    for (const event of events) {
      const time = formatTime(event.timestamp);
      const type = truncate(event.type, 25);
      const source = truncate(event.source, 20);
      console.log(`│ ${colors.dim}${time}${colors.reset} ${colors.cyan}${type.padEnd(25)}${colors.reset} ${colors.magenta}${source}${colors.reset}`);
    }
  }
  console.log(colors.bold + '└' + '─'.repeat(Math.max(0, width - 2)) + '┘' + colors.reset);
}

function renderTraces(state: MonitorState): void {
  const width = process.stdout.columns || 80;

  console.log(colors.bold + '┌─ Traces ' + '─'.repeat(Math.max(0, width - 11)) + '┐' + colors.reset);

  const traces = state.traces;
  if (traces.length === 0) {
    console.log('│ ' + colors.dim + 'No traces recorded' + colors.reset);
  } else {
    // Header
    console.log(`│ ${colors.bold}${'Time'.padEnd(12)} ${'Name'.padEnd(35)} ${'Status'.padEnd(8)} TraceID${colors.reset}`);
    console.log('│ ' + '─'.repeat(Math.max(0, width - 4)));

    for (const trace of traces.slice(-15)) {
      const statusColor = trace.status === 'ok' ? colors.green :
        trace.status === 'error' ? colors.red : colors.yellow;
      const time = formatTime(trace.startTime);
      const name = truncate(trace.name, 35);
      const traceIdShort = trace.traceId.slice(0, 8);

      console.log(`│ ${colors.dim}${time.padEnd(12)}${colors.reset} ${name.padEnd(35)} ${statusColor}${trace.status.padEnd(8)}${colors.reset} ${colors.dim}${traceIdShort}${colors.reset}`);

      // Show attributes
      const attrs = Object.entries(trace.attributes)
        .filter(([k]) => !k.startsWith('service.') && !k.startsWith('deployment.'))
        .slice(0, 3);

      if (attrs.length > 0) {
        const attrStr = attrs.map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' ');
        console.log(`│   ${colors.dim}${truncate(attrStr, width - 6)}${colors.reset}`);
      }
    }
  }

  console.log(colors.bold + '└' + '─'.repeat(Math.max(0, width - 2)) + '┘' + colors.reset);
}

function renderEvents(state: MonitorState): void {
  const width = process.stdout.columns || 80;

  console.log(colors.bold + '┌─ Events ' + '─'.repeat(Math.max(0, width - 11)) + '┐' + colors.reset);

  const events = state.events;
  if (events.length === 0) {
    console.log('│ ' + colors.dim + 'No events recorded' + colors.reset);
  } else {
    // Header
    console.log(`│ ${colors.bold}${'Time'.padEnd(12)} ${'Type'.padEnd(30)} ${'Source'.padEnd(20)} Data${colors.reset}`);
    console.log('│ ' + '─'.repeat(Math.max(0, width - 4)));

    for (const event of events.slice(-15)) {
      const time = formatTime(event.timestamp);
      const type = truncate(event.type, 30);
      const source = truncate(event.source, 20);
      const dataStr = truncate(JSON.stringify(event.data), 30);

      console.log(`│ ${colors.dim}${time.padEnd(12)}${colors.reset} ${colors.cyan}${type.padEnd(30)}${colors.reset} ${colors.magenta}${source.padEnd(20)}${colors.reset} ${colors.dim}${dataStr}${colors.reset}`);
    }
  }

  console.log(colors.bold + '└' + '─'.repeat(Math.max(0, width - 2)) + '┘' + colors.reset);
}

function renderLogs(state: MonitorState): void {
  const width = process.stdout.columns || 80;

  console.log(colors.bold + '┌─ Logs ' + '─'.repeat(Math.max(0, width - 9)) + '┐' + colors.reset);

  const logs = state.logs;
  if (logs.length === 0) {
    console.log('│ ' + colors.dim + 'No logs recorded' + colors.reset);
  } else {
    for (const log of logs.slice(-18)) {
      const levelColor = log.level === 'error' ? colors.red :
        log.level === 'warn' ? colors.yellow :
          log.level === 'info' ? colors.cyan : colors.dim;

      const time = formatTime(log.timestamp);
      const level = log.level.toUpperCase().padEnd(5);
      const component = truncate(log.component, 20);
      const event = truncate(log.event, 25);
      const message = log.message ? truncate(log.message, 40) : '';

      console.log(`│ ${colors.dim}${time}${colors.reset} ${levelColor}${level}${colors.reset} ${colors.magenta}[${component}]${colors.reset} ${event} ${colors.dim}${message}${colors.reset}`);
    }
  }

  console.log(colors.bold + '└' + '─'.repeat(Math.max(0, width - 2)) + '┘' + colors.reset);
}

function renderFooter(): void {
  console.log();
  console.log(colors.dim + '  Press: D=Dashboard T=Traces E=Events L=Logs Q=Quit R=Refresh' + colors.reset);
  console.log(colors.dim + '  Last updated: ' + new Date().toLocaleTimeString() + colors.reset);
}

function render(state: MonitorState): void {
  clearScreen();
  renderHeader(state);

  switch (state.mode) {
    case 'dashboard':
      renderDashboard(state);
      break;
    case 'traces':
      renderTraces(state);
      break;
    case 'events':
      renderEvents(state);
      break;
    case 'logs':
      renderLogs(state);
      break;
  }

  renderFooter();
}

// =============================================================================
// Main Loop
// =============================================================================

async function main(): Promise<void> {
  // Parse args
  const args = process.argv.slice(2);
  let initialMode: MonitorState['mode'] = 'dashboard';

  if (args.includes('--traces') || args.includes('-t')) {
    initialMode = 'traces';
  } else if (args.includes('--events') || args.includes('-e')) {
    initialMode = 'events';
  } else if (args.includes('--logs') || args.includes('-l')) {
    initialMode = 'logs';
  }

  const state: MonitorState = {
    mode: initialMode,
    lastUpdate: new Date(),
    traces: [],
    events: [],
    logs: [],
    systemHealth: getSystemHealth()
  };

  // Setup keyboard input
  readline.emitKeypressEvents(process.stdin);
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
  }

  process.stdin.on('keypress', (str, key) => {
    if (key.ctrl && key.name === 'c') {
      process.exit(0);
    }

    switch (key.name) {
      case 'q':
        process.exit(0);
        break;
      case 'd':
        state.mode = 'dashboard';
        refresh();
        break;
      case 't':
        state.mode = 'traces';
        refresh();
        break;
      case 'e':
        state.mode = 'events';
        refresh();
        break;
      case 'l':
        state.mode = 'logs';
        refresh();
        break;
      case 'r':
        refresh();
        break;
    }
  });

  function refresh(): void {
    state.traces = loadTraces(20);
    state.events = loadEvents(20);
    state.logs = loadLogs(20);
    state.systemHealth = getSystemHealth();
    state.lastUpdate = new Date();
    render(state);
  }

  // Initial render
  refresh();

  // Auto-refresh
  setInterval(refresh, REFRESH_INTERVAL);

  // Keep process alive
  process.stdin.resume();
}

main().catch(err => {
  console.error('Monitor error:', err);
  process.exit(1);
});
