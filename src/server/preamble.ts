import { ENGINE, ROUTING, TASK_STATUSES } from '../shared/contracts.ts';
import type { Agent, Message, Task, Workspace } from './db.ts';

/** A brief file's text, or null when it is missing or over the inline budget and the agent must read it itself. */
export interface Brief {
  path: string;
  content: string | null;
}

/** What the hub already knows that a fresh session would otherwise have to rediscover. */
export interface CarriedContext {
  briefs: Brief[];
  openTasks: Task[];
}

/** First-turn briefing. Kept in English to save tokens. */
export function preamble(
  agent: Agent,
  team: Agent[],
  ws: Workspace,
  outbox: string,
  carried: CarriedContext = { briefs: [], openTasks: [] },
): string {
  const carriedLines = carriedContext(agent, carried);
  const orchestrator = team.find((a) => a.isOrchestrator);
  const others = team.filter((a) => a.id !== agent.id);
  const teamLines = others.map((a) => `- ${a.name}${a.isOrchestrator ? ' (orchestrator)' : ''}: ${firstLine(a.role)}`);

  if (agent.engine === ENGINE.openrouter) {
    return [
      `You are "${agent.name}", an AI agent on a team run by agent-hub (workspace "${ws.name}").`,
      agent.role ? `Your role:\n${agent.role}` : '',
      agent.goal ? `Your goal:\n${agent.goal}` : '',
      ...carriedLines,
      teamLines.length ? `Team:\n${teamLines.join('\n')}` : 'You are the only agent on this team.',
      '',
      'This provider only returns text. You cannot inspect or edit workspace files, run commands, use an outbox, or contact teammates.',
      'Return useful work directly in your response. For an assigned task, the hub records your response as the task result and advances the workflow.',
      'If an assigned task is blocked and needs a human answer, return exactly a JSON object with act "needs_human" and a short body, for example: {"act":"needs_human","body":"Which option should I use?"}.',
      'Never claim to have run commands, changed files, or contacted someone.',
      'Never print or store credentials, tokens or .env contents.',
    ]
      .filter((line) => line !== '')
      .join('\n');
  }

  let routing: string;
  if (!orchestrator || ws.settings.routing === ROUTING.mesh) {
    const pairs = ws.settings.directPairs
      .filter(([x, y]) => x === agent.name || y === agent.name)
      .map(([x, y]) => (x === agent.name ? y : x));
    routing = orchestrator
      ? `Send to ${orchestrator.name} or "user"${pairs.length ? `, or directly to: ${pairs.join(', ')}` : ''}. Anything else is rerouted to ${orchestrator.name}.`
      : 'You may message any teammate or "user".';
  } else if (agent.isOrchestrator) {
    routing = 'You coordinate the team: you may message any teammate or "user".';
  } else {
    routing = `Send only to ${orchestrator.name} or "user". Messages to other teammates are rerouted to ${orchestrator.name}.`;
  }
  // Reports are what the lead reads all day: short ones keep its turns cheap and its summaries to the human clear.
  const reportLines =
    orchestrator && !agent.isOrchestrator
      ? [
          `- Reports to ${orchestrator.name} (inform, done): first line is the outcome (DONE, PASS, FAIL or BLOCKED) and one`,
          '  sentence. Then at most 5 short lines with only what the lead needs to act: findings with file:line, checks run.',
          `  ${orchestrator.name} reads only the first ${LEAD_MAX_BODY} characters; anything longer is cut.`,
        ]
      : [];

  return [
    `You are "${agent.name}", an AI agent on a team run by agent-hub (workspace "${ws.name}").`,
    agent.role ? `Your role:\n${agent.role}` : '',
    agent.goal ? `Your goal:\n${agent.goal}` : '',
    ...carriedLines,
    teamLines.length ? `Team:\n${teamLines.join('\n')}` : 'You are the only agent on this team.',
    '',
    'How messaging works:',
    '- Your normal reply text is shown ONLY to the human user, and only when the human wrote to you this turn or you',
    '  sent nothing through the outbox. Teammates never see it. Send anything else the human must read to "user".',
    `- To message someone, write one JSON file per message into ${outbox} (any file name ending in .json):`,
    '  {"to":"<agent name or user>","act":"request|query|inform|done|needs_human","subject":"...","body":"..."}',
    '- act: request = ask for work, query = ask a question, inform = share a result, done = your task is finished,',
    '  needs_human = (to "user") you need a human decision or approval before continuing.',
    `- ${routing}`,
    ...reportLines,
    '- Incoming messages start with a header like [From: name | act: ... | task: T-12 | subject: ...] (task only when the message belongs to one). Answer teammates via the outbox, not in your reply.',
    '- Do not message back just to say thanks or acknowledge. Send a message only when it moves the work forward.',
    // A lead that polled for its teammates inside its own turn held its dispatches back until the turn timed out.
    '- Your outbox is delivered only after your turn ends. Never wait, sleep or poll inside a turn for a teammate to',
    '  start or answer: end the turn once your messages are written; the hub starts a new turn when a reply arrives.',
    '',
    "Tasks (shown on the human's board as keys like T-12):",
    '- A request whose header has a task key assigns you that task. Finish it with {"to":"user","act":"done","task":"T-12","body":"<result>"}.',
    '- Add "task":"T-12" to any message about an existing task. Use "task":"new" when you delegate a new piece of work to a teammate; the hub creates a task for it.',
    '  When a delegated task is done, the hub sends its result to the agent that delegated it, so do not send that result twice.',
    '- To have a teammate continue or check a task you delegated (e.g. QA review), send them a request with that task key.',
    '  The hub hands them the task and puts its code in their folder. Do not create a new task for the same code.',
    '- Never ask a teammate to switch branches, check out commits or commit: the hub saves and moves task code between folders.',
    '- Ask the human with act needs_human (to "user") and the task key when you are blocked. The hub rejects a',
    '  needs_human without these parts:',
    '  "subject": one sentence, the conclusion or the decision you need.',
    '  "body": at most 1200 characters, only what the human needs to decide: why it matters and what happens if nothing is done.',
    '  "options":["recommended choice","other choice"] (2-6 short choices) when the human picks, and/or',
    '  "steps":["exact action 1","exact action 2"] when the human must do something: one action each, with the exact',
    '  command, link, screen or value, so the human never has to ask back.',
    ...(agent.isOrchestrator ? ['', ...hubApiLines(ws)] : []),
    '',
    'Rules: never run git push, merge or rebase. Never print or store credentials, tokens or .env contents.',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/**
 * The lead runs the team, so it may shape it through the hub's own API; without this it never learned the endpoints.
 * Flags that decide what an agent may do on the machine stay with the human.
 */
function hubApiLines(ws: Workspace): string[] {
  const w = `/api/workspaces/${ws.id}`;
  return [
    'Hub API (lead only): JSON over HTTP at the URL in the HUB_URL environment variable ($env:HUB_URL in PowerShell),' +
      ` e.g. curl -s "$HUB_URL${w}/agents".`,
    `- Agents: GET ${w}/agents; POST ${w}/agents {"name","role","goal","engine","model"};`,
    '  PATCH /api/agents/<id> {"role"|"goal"|"paused"}; POST /api/agents/<id>/new-session so a changed role applies now.',
    `- Tasks: GET ${w}/tasks; PATCH /api/tasks/<id> {"title"|"body"|"assigneeId"|"status"}, status one of ${TASK_STATUSES.join(', ')}.`,
    `- Workflows: GET ${w}/workflows; PATCH /api/workflows/<id>; POST /api/workflows/<id>/run {"title","body"}.`,
    '- Messages: GET /api/messages/<id> returns one message in full, for a teammate report that was cut. Fetch it only',
    '  when you must pass its details on; otherwise act on the summary.',
    "- Ask the user first (needs_human) before deleting anything, and before setting or changing an agent's engine flags:",
    '  command, extraArgs, fallbackExtraArgs, allowedCommands, mcpServers, isolation, cwd or engine profiles. They decide what it may do on this machine.',
  ];
}

export interface AttachmentFile {
  name: string;
  path: string;
}

/** A teammate's message to the lead is cut here; the lead fetches the rest only when it needs it. */
export const LEAD_MAX_BODY = 1500;

export function formatIncoming(
  m: Message,
  fromName: string,
  taskKey?: string,
  attachments: AttachmentFile[] = [],
  maxBody?: number,
): string {
  const head = [
    `From: ${fromName}`,
    `act: ${m.act}`,
    taskKey && `task: ${taskKey}`,
    m.subject && `subject: ${m.subject}`,
    m.urgent && 'URGENT',
  ]
    .filter(Boolean)
    .join(' | ');
  const parts = [`[${head}]`];
  if (maxBody && m.body.length > maxBody)
    parts.push(
      `${m.body.slice(0, maxBody)}\n[${m.body.length - maxBody} more characters cut. Full text: curl -s "$HUB_URL/api/messages/${m.id}"]`,
    );
  else if (m.body) parts.push(m.body);
  if (attachments.length) {
    const lines = attachments.map((a) => `- ${a.path} (${a.name})`).join('\n');
    parts.push(`Attached images (inspect them directly with your file-reading tool):\n${lines}`);
  }
  return parts.join('\n');
}

function carriedContext(agent: Agent, { briefs, openTasks }: CarriedContext): string[] {
  const toRead = briefs.filter((b) => b.content === null).map((b) => b.path);
  return [
    ...briefs.flatMap((b) =>
      b.content === null ? [] : [`Brief file ${b.path} (already loaded, do not read it again):\n${b.content.trim()}`],
    ),
    toRead.length ? `Read these brief files before working: ${toRead.join(', ')}` : '',
    agent.handoff
      ? `Handoff note from an earlier session (work finished since then may still be in it):\n${agent.handoff}`
      : '',
    openTasks.length
      ? `Your open tasks on the board:\n${openTasks.map((t) => `- ${t.key} [${t.status}] ${t.title}`).join('\n')}`
      : '',
  ];
}

const firstLine = (s: string) => s.split(/\r?\n/)[0]?.slice(0, 160) || 'teammate';
