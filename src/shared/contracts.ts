/** Domain values shared by server and UI. Compare against these, never against raw strings. */
type ValueOf<T> = T[keyof T];

/** Sender/recipient id of the human. Agents use their own ids. */
export const USER_ID = 'user';
/** Agent names keep the casing the user typed but work as case-insensitive handles (`to`, direct pairs). */
export const isSameAgentName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** Sender id of messages the hub writes itself (workflow briefings). */
export const HUB_ID = 'hub';
/** createdBy of tasks started by a workflow schedule. */
export const SCHEDULER_ID = 'schedule';

export const ENGINE = {
  claude: 'claude',
  codex: 'codex',
  antigravity: 'antigravity',
  cursor: 'cursor',
  openrouter: 'openrouter',
  custom: 'custom',
} as const;
export type Engine = ValueOf<typeof ENGINE>;
export const ENGINES = Object.values(ENGINE);

/**
 * One set-up of an engine: its name, command, flags and models. Every CLI has a built-in one whose id is the engine
 * itself; users add more, e.g. a second account.
 */
export interface EngineProfile {
  id: string;
  engine: Engine;
  label: string;
  command: string;
  /** Flags new agents on this profile start with. */
  extraArgs: string;
  isEnabled: boolean;
  /** Ids left out of the model picker. */
  hiddenModels: string[];
  customModels: EngineModel[];
}

export interface EngineProfileInfo extends EngineProfile {
  /** The CLI as set up on this machine, with its normal sign-in; added profiles sign in to an account of their own. */
  isBuiltIn: boolean;
}

/** Model lists read from the CLIs themselves; they replace the built-in ones. */
export type EngineModels = Partial<Record<Engine, EngineModel[]>>;

export const LOGIN_STATUS = { idle: 'idle', running: 'running', done: 'done', failed: 'failed' } as const;

/** The sign-in a CLI is running in the background. */
export interface EngineLogin {
  status: (typeof LOGIN_STATUS)[keyof typeof LOGIN_STATUS];
  /** The web page it waits for; null until the CLI prints it. */
  url: string | null;
  /** Whether that page may end on a code to hand back to the CLI. */
  acceptsCode: boolean;
}

/**
 * Variable that moves a CLI's own folder, sign-in included (verified on Claude Code 2.1.329 and Codex 0.164.0).
 * Antigravity and Grok Build (cursor) have none, so they keep one account per machine and cannot be added twice.
 */
export const ENGINE_HOME_ENV: Partial<Record<Engine, string>> = {
  [ENGINE.claude]: 'CLAUDE_CONFIG_DIR',
  [ENGINE.codex]: 'CODEX_HOME',
};

/** Id of the profile an agent runs on; agents store an empty profile for the engine's built-in one. */
export const profileKey = (engine: Engine, profile: string | undefined) => profile || engine;

export const ISOLATION = { worktree: 'worktree', shared: 'shared', custom: 'custom' } as const;
export type Isolation = ValueOf<typeof ISOLATION>;
export const ISOLATIONS = Object.values(ISOLATION);

export const RESET_POLICY = { never: 'never', turns: 'turns', context: 'context' } as const;
export type ResetPolicy = ValueOf<typeof RESET_POLICY>;
export const RESET_POLICIES = Object.values(RESET_POLICY);
/** Engines an agent can fall back to: CLIs with their own plan, files and outbox (not text-only or custom). */
export const FALLBACK_ENGINES: readonly Engine[] = [ENGINE.claude, ENGINE.codex, ENGINE.antigravity, ENGINE.cursor];
/** Default context size (tokens) at which the hub writes a handoff note and starts a fresh session. */
export const DEFAULT_CONTEXT_LIMIT = 100_000;

export const ACT = {
  request: 'request',
  query: 'query',
  inform: 'inform',
  done: 'done',
  needsHuman: 'needs_human',
  reply: 'reply',
} as const;
export type Act = ValueOf<typeof ACT>;

export const MESSAGE_STATUS = {
  queued: 'queued',
  held: 'held',
  running: 'running',
  delivered: 'delivered',
  failed: 'failed',
} as const;
export type MessageStatus = ValueOf<typeof MESSAGE_STATUS>;

export const AGENT_STATUS = { idle: 'idle', working: 'working', paused: 'paused', held: 'held' } as const;
export type AgentStatus = ValueOf<typeof AGENT_STATUS>;

export const TASK_STATUS = {
  todo: 'todo',
  doing: 'doing',
  review: 'review',
  blocked: 'blocked',
  done: 'done',
  archived: 'archived',
} as const;
export type TaskStatus = ValueOf<typeof TASK_STATUS>;
export const TASK_STATUSES = Object.values(TASK_STATUS);

export const RUN_STATUS = { running: 'running', ok: 'ok', failed: 'failed' } as const;
export type RunStatus = ValueOf<typeof RUN_STATUS>;

export const ROUTING = { star: 'star', mesh: 'mesh' } as const;
export type Routing = ValueOf<typeof ROUTING>;

export const TRIGGER_KIND = { manual: 'manual', schedule: 'schedule' } as const;
export type TriggerKind = ValueOf<typeof TRIGGER_KIND>;

export const DECISION = { approve: 'approve', reject: 'reject' } as const;
/** How long a failed message nobody retried or dismissed stays in Needs you. */
export const FAILURE_WINDOW_MS = 3 * 24 * 60 * 60_000;
export type Decision = ValueOf<typeof DECISION>;

export const REPORT_KIND = { daily: 'daily', sprint: 'sprint', monthly: 'monthly' } as const;
export type ReportKind = ValueOf<typeof REPORT_KIND>;
export const REPORT_KINDS = Object.values(REPORT_KIND);

/** When the hub closes reports on its own, and who writes their summary. */
export interface ReportSettings {
  /** Kinds written on schedule: daily every day, sprint on its last day, monthly on the month's last day. */
  scheduled: Record<ReportKind, boolean>;
  /** Local "HH:MM" at which scheduled reports close, e.g. the end of the workday. */
  time: string;
  /** First day of a sprint, "YYYY-MM-DD"; later sprints follow back to back. Empty: no sprint reports. */
  sprintStart: string;
  sprintDays: number;
  /** Agent asked to add a written summary to each report; empty for numbers only. */
  writerId: string;
  /** Extra instructions for the writer, e.g. what else to cover. */
  writerNote: string;
  /** Jira issue link without the key, e.g. "https://acme.atlassian.net/browse/"; empty when there is no Jira. */
  jiraUrl: string;
  /** Jira project keys found in task text, comma-separated, e.g. "SCRUM, OPS". */
  jiraProjects: string;
}

export const DEFAULT_REPORT_SETTINGS: ReportSettings = {
  scheduled: { daily: false, sprint: false, monthly: false },
  time: '17:00',
  sprintStart: '',
  sprintDays: 14,
  writerId: '',
  writerNote: '',
  jiraUrl: '',
  jiraProjects: '',
};

export interface WorkspaceSettings {
  engineDefaults: EngineDefaults;
  reports: ReportSettings;
  routing: Routing;
  /** Agent-name pairs allowed to talk directly when routing is mesh. */
  directPairs: [string, string][];
  maxConcurrent: number;
  maxTurnsPerHour: number;
  turnTimeoutMin: number;
  /** Agent-to-agent messages allowed in one chain before a human must step in (0 disables the loop guard). */
  maxHops: number;
  /** Seconds a teammate's inform or done waits for the lead, so several wake it in one turn; 0 sends each at once. */
  leadBatchSec: number;
  /** Hold mail while the engine's plan usage is at or above this percent; 100 only stops at the limit itself. */
  quotaPausePercent: number;
}

export interface EngineDefaults {
  engine: Engine;
  /** Empty = the engine's built-in profile. */
  engineProfile: string;
  model: string;
  command: string;
  extraArgs: string;
  fallbackEngine: Engine | null;
  fallbackProfile: string;
  fallbackModel: string;
  fallbackExtraArgs: string;
}

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  engineDefaults: {
    engine: ENGINE.claude,
    engineProfile: '',
    model: '',
    command: 'claude',
    extraArgs: '--permission-mode acceptEdits',
    fallbackEngine: null,
    fallbackProfile: '',
    fallbackModel: '',
    fallbackExtraArgs: '',
  },
  reports: DEFAULT_REPORT_SETTINGS,
  routing: ROUTING.star,
  directPairs: [],
  maxConcurrent: 2,
  maxTurnsPerHour: 30,
  turnTimeoutMin: 30,
  maxHops: 8,
  leadBatchSec: 180,
  quotaPausePercent: 100,
};

export interface Workspace {
  id: string;
  name: string;
  repoPath: string;
  worktreesDir: string;
  settings: WorkspaceSettings;
}

export interface WorkspaceFileEntry {
  /** Workspace-relative POSIX path; directories end with `/`. */
  path: string;
  isDir: boolean;
}

export interface Agent {
  id: string;
  workspaceId: string;
  name: string;
  role: string;
  goal: string;
  briefFiles: string[];
  engine: Engine;
  /** Empty = the engine's built-in profile. */
  engineProfile: string;
  model: string;
  command: string;
  extraArgs: string;
  isolation: Isolation;
  cwd: string;
  isOrchestrator: boolean;
  tint: string;
  avatarSeed: string;
  resetPolicy: ResetPolicy;
  resetValue: number;
  /** Note the agent wrote for itself when the hub last rotated its session; fed into the next fresh session. */
  handoff: string;
  /** Start the CLI without the user's plugins, MCP servers and extra tools (Claude only). */
  isLean: boolean;
  /**
   * MCP servers the agent loads, by the name its CLI gives them (e.g. `plugin:design:atlassian`). Empty: none in
   * Claude lean mode, otherwise every server the CLI is configured with.
   */
  mcpServers: string[];
  /** Shell commands Claude runs without asking, with any arguments (e.g. `npm test`). */
  allowedCommands: string[];
  /** CLI engine the agent switches to while its own engine is out of quota; null = wait instead. */
  fallbackEngine: Engine | null;
  /** Profile of the fallback engine, which may be another account of the agent's own engine; empty = built-in. */
  fallbackProfile: string;
  /** Model on the fallback engine; empty = that CLI's default. */
  fallbackModel: string;
  /** Extra CLI flags on the fallback engine; empty = that engine's default flags. */
  fallbackExtraArgs: string;
  /** The engine the current session runs on when it is not `engine` (the agent is on its fallback). */
  activeEngine: Engine | null;
  activeProfile: string;
  sessionId: string | null;
  turnsInSession: number;
  paused: boolean;
  status: AgentStatus;
}

export interface Attachment {
  id: string;
  name: string;
  mime: string;
}

export const ALLOWED_IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIMES)[number];
export const MAX_ATTACHMENTS_PER_MESSAGE = 6;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export interface Message {
  id: string;
  workspaceId: string;
  fromId: string;
  toId: string;
  act: Act;
  subject: string;
  body: string;
  status: MessageStatus;
  holdReason: string | null;
  urgent: boolean;
  decision: Decision | null;
  parentId: string | null;
  runId: string | null;
  taskId: string | null;
  /** Choices an agent offers with a needs_human question; the human may still answer freely. */
  options: string[];
  /** Images attached by the user when sending the message. */
  attachments: Attachment[];
  createdAt: string;
}

/** Bounds for needs_human options, checked when an agent's outbox is read. */
export const ASK_OPTIONS_MAX = 6;
export const ASK_OPTION_MAX_LENGTH = 160;

export interface WorkflowStep {
  id: string;
  name: string;
  agentId: string | null;
  instruction: string;
  /** Human must approve the result before the task moves on. */
  approval: boolean;
  /** Where a rejected result goes back to (default: this step). */
  onReject: string | null;
}

export interface WorkflowTrigger {
  kind: TriggerKind;
  cron: string;
  /** Title for tasks created by the schedule; {date} is replaced. */
  title: string;
  body: string;
}

export interface Workflow {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  steps: WorkflowStep[];
  trigger: WorkflowTrigger;
  enabled: boolean;
  lastRunKey: string | null;
  createdAt: string;
}

export interface Task {
  id: string;
  workspaceId: string;
  key: string;
  title: string;
  body: string;
  workflowId: string | null;
  stepId: string | null;
  status: TaskStatus;
  /** Agent id, USER_ID, or null. */
  assigneeId: string | null;
  createdBy: string;
  /** Latest result handed in for the current step. */
  result: string;
  /** Why the task waits on the human (question or approval note). */
  waitingReason: string;
  /** Commit the task's code started from; empty until a worktree agent works on it. */
  baseCommit: string;
  createdAt: string;
  updatedAt: string;
}

export interface FileChange {
  path: string;
  added: number;
  deleted: number;
  /** Null when the diff is too large to show. */
  patch: string | null;
}

export interface TaskChanges {
  /** Name git commands accept, e.g. `git merge <branch>`. */
  branch: string;
  files: FileChange[];
}

export interface Run {
  id: string;
  agentId: string;
  messageId: string | null;
  startedAt: string;
  endedAt: string | null;
  status: RunStatus;
  exitCode: number | null;
  output: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  costUsd: number;
  /** Context size after the turn (last model call's prompt); 0 when the engine does not report it. */
  contextTokens: number;
  sessionId: string | null;
}

export const TERMINAL_KIND = {
  /** A CLI session started; text is the model when the CLI says. */
  start: 'start',
  /** A message handed to the agent for this turn. */
  input: 'input',
  text: 'text',
  thinking: 'thinking',
  /** A shell command; `tool` is any other call (reading, editing, searching). */
  shell: 'shell',
  tool: 'tool',
  output: 'output',
  error: 'error',
} as const;
export type TerminalKind = ValueOf<typeof TERMINAL_KIND>;

export interface TerminalLine {
  kind: TerminalKind;
  text: string;
}

export interface TerminalEntry extends TerminalLine {
  /** Grows by one per entry of the run, so a reader can ask only for what it has not seen. */
  seq: number;
  at: string;
}

/** Entries kept per turn, on the server and on the page. */
export const TERMINAL_MAX_ENTRIES = 500;

/** What an agent's current turn (or, when idle, its last one) printed. */
export interface TerminalOutput {
  runId: string | null;
  status: RunStatus | null;
  /** Folder the agent works in; empty when not known. */
  cwd: string;
  startedAt: string | null;
  endedAt: string | null;
  /** Oldest entries no longer kept, because the turn printed more than the buffer holds. */
  droppedEntries: number;
  entries: TerminalEntry[];
}

export interface EngineModel {
  id: string;
  label: string;
}

export interface EngineInfo {
  id: Engine;
  label: string;
  supported: boolean;
  /** Binary the form fills in when this engine is picked; empty for custom. */
  defaultCommand: string;
  /** Flags a new agent on this engine starts with (e.g. permission mode). */
  defaultExtraArgs: string;
  /** Whether defaultCommand resolves on PATH; null when the check could not tell. */
  installed: boolean | null;
  /** Whether a remote API provider has its required server configuration. */
  configured: boolean | null;
  /** Official install guide; null for engines with nothing to install. */
  installUrl: string | null;
  /** The CLI's own sign-in command; null for engines with no account on this machine. */
  loginCommand: string | null;
  models: EngineModel[];
  /** Common flags the form offers as on/off choices, so nobody has to know the CLI's syntax. */
  argPresets: EngineArgPreset[];
}

export interface EngineStatus {
  engine: Engine;
  /** Profile id. */
  profile: string;
  installed: boolean | null;
  version: string | null;
  /** As the CLI itself says; null when it does not tell. */
  isSignedIn: boolean | null;
  plan: string | null;
}

/** One flag set of an engine's CLI; the UI names it by `agents.argPreset.<id>`. */
export interface EngineArgPreset {
  id: string;
  args: string;
  /** Presets of one group exclude each other (e.g. two sandbox modes). */
  group?: string;
}

const argTokens = (s: string) => s.split(/\s+/).filter(Boolean);

function argsIndex(value: string[], args: string[]): number {
  if (!args.length) return -1;
  for (let i = 0; i + args.length <= value.length; i++) if (args.every((a, j) => value[i + j] === a)) return i;
  return -1;
}

/** Whether `args` appears in `value` as whole tokens, in order. */
export function hasArgs(value: string, args: string): boolean {
  return argsIndex(argTokens(value), argTokens(args)) >= 0;
}

function withoutArgs(value: string, args: string): string {
  const tokens = argTokens(value);
  const i = argsIndex(tokens, argTokens(args));
  if (i < 0) return value.trim();
  tokens.splice(i, argTokens(args).length);
  return tokens.join(' ');
}

/**
 * Turns one preset on or off in a free-text flag string, dropping the other presets of its group when it turns on.
 * shortcut: splits on whitespace, so a quoted value with double spaces in the same string collapses to one space.
 */
export function toggleArgPreset(
  value: string,
  preset: EngineArgPreset,
  presets: EngineArgPreset[],
  isOn: boolean,
): string {
  let next = withoutArgs(value, preset.args);
  if (!isOn) return next;
  for (const other of presets) if (preset.group && other.group === preset.group) next = withoutArgs(next, other.args);
  return [next, preset.args].filter(Boolean).join(' ');
}

/** Engines whose MCP config the hub can add a server to, through the CLI's own `mcp add`. */
export const MCP_ENGINES: readonly Engine[] = [ENGINE.claude, ENGINE.codex];
export const MCP_TRANSPORT = { stdio: 'stdio', http: 'http' } as const;
export type McpTransport = ValueOf<typeof MCP_TRANSPORT>;

/** A server to add to the user-level MCP config of each picked CLI. */
export interface McpServerInput {
  name: string;
  transport: McpTransport;
  /** stdio only. */
  command: string;
  args: string[];
  env: Record<string, string>;
  /** http only. */
  url: string;
  engines: Engine[];
}

export interface Meta {
  version: string;
  latestVersion: string | null;
  engines: EngineInfo[];
  engineProfiles: EngineProfileInfo[];
  isolations: Agent['isolation'][];
  resetPolicies: Agent['resetPolicy'][];
  /** MCP servers found in the user's Claude Code config and plugins, for the agent's MCP picker. */
  claudeMcpServers: string[];
  /** MCP servers declared in the user's Codex config.toml, for the agent's MCP picker. */
  codexMcpServers: string[];
  defaults: WorkspaceSettings;
}

export interface TokenTotal {
  agentId: string;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  costUsd: number;
}

/**
 * Tokens the model actually processed for the work: input, output and new cache writes.
 * Cache reads are left out: they repeat the session context every turn and would dwarf everything else.
 */
export const workTokens = (t: Pick<TokenTotal, 'inputTokens' | 'outputTokens' | 'cacheWriteTokens'>) =>
  t.inputTokens + t.outputTokens + t.cacheWriteTokens;

export type WorkflowInput = Pick<Workflow, 'name' | 'description' | 'steps' | 'trigger' | 'enabled'>;

export interface ReportTask {
  id: string;
  key: string;
  title: string;
  assigneeId: string | null;
  waitingReason: string;
  /** Jira issues the task names; absent in reports closed before Jira links existed. */
  jiraKeys?: string[];
}

export interface ReportQuestion {
  id: string;
  fromId: string;
  subject: string;
  body: string;
  createdAt: string;
}

export interface ReportAgentStats {
  agentId: string;
  turns: number;
  failedTurns: number;
  /** Tokens the agent worked through (input, output, cache writes); cache reads are left out as they cost little. */
  tokens: number;
  costUsd: number;
}

/** What the hub counted for a period, frozen when the report closed. */
export interface ReportStats {
  /** Tasks finished in the period. */
  done: ReportTask[];
  createdCount: number;
  /** Open at closing time. */
  inProgress: ReportTask[];
  blocked: ReportTask[];
  review: ReportTask[];
  /** Questions to the human still unanswered at closing time. */
  questions: ReportQuestion[];
  agents: ReportAgentStats[];
}

export interface Report {
  id: string;
  workspaceId: string;
  kind: ReportKind;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  stats: ReportStats;
  writerId: string | null;
  /** The writer's summary; empty while it is still writing or when there is no writer. */
  summary: string;
}

/** Plan limits are per engine account (shared by every agent on that engine), not per agent. */
/** `quota`: a provider limit with no known window, known only once it is hit (Antigravity). */
export const LIMIT_WINDOW = { session: 'session', week: 'week', quota: 'quota', month: 'month' } as const;
export type LimitWindow = ValueOf<typeof LIMIT_WINDOW>;

export const USAGE_STATUS = {
  ok: 'ok',
  notInstalled: 'notInstalled',
  /** The engine exposes no limits the hub can read. */
  noSource: 'noSource',
  /** Readable, but nothing recorded yet (e.g. Codex before its first session). */
  noReading: 'noReading',
  /** Installed, but its CLI has no signed-in account. */
  notSignedIn: 'notSignedIn',
  error: 'error',
} as const;
export type UsageStatus = ValueOf<typeof USAGE_STATUS>;

export interface UsageWindow {
  window: LimitWindow;
  usedPercent: number;
  resetsAt: string | null;
}

export interface EngineUsage {
  engine: Engine;
  /** Profile id. */
  profile: string;
  label: string;
  plan: string | null;
  status: UsageStatus;
  windows: UsageWindow[];
}

export interface UsageReport {
  takenAt: string;
  engines: EngineUsage[];
}
