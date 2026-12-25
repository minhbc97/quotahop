import {
  ACT,
  HUB_ID,
  REPORT_KIND,
  TASK_STATUS,
  type ReportKind,
  type ReportSettings,
  type ReportStats,
  type ReportTask,
  type Task,
  type Workspace,
} from '../shared/contracts.ts';
import {
  createMessage,
  createReport,
  getAgent,
  getTask,
  hasReportSince,
  listTasks,
  listWorkspaces,
  openQuestions,
  runStatsBetween,
  setReportRequest,
  tasksCreatedBetween,
  tasksDoneBetween,
} from './db.ts';
import { emit } from './events.ts';

/**
 * Reports the hub writes from its own records, so nothing depends on an agent remembering to report. Days, sprints
 * and months are in the hub machine's local time, like workflow schedules.
 */

const DAY_MS = 86_400_000;
const QUESTION_PREVIEW_CHARS = 500;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const JIRA_PROJECT_PATTERN = /^[A-Z][A-Z0-9_]*$/;
/** Enough of a task's result for the writer to tell in plain words what it changed. */
const RESULT_PREVIEW_CHARS = 300;

export const isReportTime = (time: string) => TIME_PATTERN.test(time);

/** Project keys from the comma-separated setting, upper-cased; null when one is not a Jira project key. */
export function parseJiraProjects(text: string): string[] | null {
  const keys = text
    .split(',')
    .map((key) => key.trim().toUpperCase())
    .filter(Boolean);
  return keys.every((key) => JIRA_PROJECT_PATTERN.test(key)) ? [...new Set(keys)] : null;
}

/**
 * Jira keys of these projects the task names. The title and result say which issue the task is for; the body is read
 * only without them, since a brief often cites related issues too.
 */
export function jiraKeysOf(task: Pick<Task, 'title' | 'body' | 'result'>, projects: string[]): string[] {
  if (projects.length === 0) return [];
  const pattern = new RegExp(`\\b(?:${projects.join('|')})-\\d+\\b`, 'g');
  const find = (text: string) => [...new Set(text.match(pattern) ?? [])];
  const named = find(`${task.title}\n${task.result}`);
  return named.length ? named : find(task.body);
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Local midnight of a "YYYY-MM-DD" day, or null when it is not a real date. */
export function parseDay(day: string): Date | null {
  if (!DATE_PATTERN.test(day)) return null;
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

/** Whole days from `from` to `to`; rounding absorbs a daylight-saving hour. */
const daysBetween = (from: Date, to: Date) => Math.round((startOfDay(to).getTime() - from.getTime()) / DAY_MS);

/** Day index of `at` inside its sprint, and the sprint's first day; null before the first sprint or without one. */
function sprintAt(settings: ReportSettings, at: Date): { start: Date; dayIndex: number } | null {
  const first = parseDay(settings.sprintStart);
  if (!first || settings.sprintDays < 1) return null;
  const days = daysBetween(first, at);
  if (days < 0) return null;
  const dayIndex = days % settings.sprintDays;
  return { start: new Date(first.getFullYear(), first.getMonth(), first.getDate() + days - dayIndex), dayIndex };
}

/** The period a report of this kind covers when it closes at `at`: from the period's first day up to `at`. */
export function reportPeriod(kind: ReportKind, settings: ReportSettings, at: Date): { start: Date; end: Date } | null {
  if (kind === REPORT_KIND.daily) return { start: startOfDay(at), end: at };
  if (kind === REPORT_KIND.monthly) return { start: new Date(at.getFullYear(), at.getMonth(), 1), end: at };
  const sprint = sprintAt(settings, at);
  return sprint ? { start: sprint.start, end: at } : null;
}

/** Kinds whose scheduled report closes at this minute. */
export function dueReportKinds(settings: ReportSettings, at: Date): ReportKind[] {
  const hhmm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  if (hhmm !== settings.time) return [];
  const isLastDayOfMonth = new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1).getDate() === 1;
  const sprint = sprintAt(settings, at);
  const isLastDayOfSprint = !!sprint && sprint.dayIndex === settings.sprintDays - 1;
  return [
    ...(settings.scheduled.daily ? [REPORT_KIND.daily] : []),
    ...(settings.scheduled.sprint && isLastDayOfSprint ? [REPORT_KIND.sprint] : []),
    ...(settings.scheduled.monthly && isLastDayOfMonth ? [REPORT_KIND.monthly] : []),
  ];
}

export function reportStats(workspaceId: string, start: Date, end: Date, jiraProjects: string[] = []): ReportStats {
  const [from, to] = [start.toISOString(), end.toISOString()];
  const toReportTask = (task: Task): ReportTask => ({
    id: task.id,
    key: task.key,
    title: task.title,
    assigneeId: task.assigneeId,
    waitingReason: task.waitingReason,
    jiraKeys: jiraKeysOf(task, jiraProjects),
  });
  const tasks = listTasks(workspaceId);
  const withStatus = (status: Task['status']) => tasks.filter((task) => task.status === status).map(toReportTask);
  return {
    done: tasksDoneBetween(workspaceId, from, to).map(toReportTask),
    createdCount: tasksCreatedBetween(workspaceId, from, to),
    inProgress: withStatus(TASK_STATUS.doing),
    blocked: withStatus(TASK_STATUS.blocked),
    review: withStatus(TASK_STATUS.review),
    questions: openQuestions(workspaceId).map((m) => ({
      id: m.id,
      fromId: m.fromId,
      subject: m.subject,
      body: m.body.slice(0, QUESTION_PREVIEW_CHARS),
      createdAt: m.createdAt,
    })),
    agents: runStatsBetween(workspaceId, from, to),
  };
}

const hasActivity = (stats: ReportStats) => stats.agents.length > 0 || stats.done.length > 0 || stats.createdCount > 0;

const taskLine = (task: ReportTask, detail = '') =>
  `  - ${task.title}${task.jiraKeys?.length ? ` [Jira: ${task.jiraKeys.join(', ')}]` : ''}${detail ? ` -- ${detail}` : ''}`;

const taskLines = (tasks: ReportTask[]) =>
  tasks.length ? tasks.map((task) => taskLine(task, task.waitingReason)) : ['  - none'];

/** What a finished task changed, in the words of its own result, so the writer needs no lookups. */
const doneLines = (tasks: ReportTask[], results: Map<string, string>) =>
  tasks.length
    ? tasks.map((task) =>
        taskLine(task, (results.get(task.id) ?? '').replace(/\s+/g, ' ').slice(0, RESULT_PREVIEW_CHARS)),
      )
    : ['  - none'];

const doneResults = (stats: ReportStats) =>
  new Map(stats.done.map((task) => [task.id, getTask(task.id)?.result ?? '']));

/**
 * The brief the writer gets. Its reply is the report the user reads first, so it asks for plain words grouped by
 * product area instead of a task list: the task cards stay on the page for detail.
 */
function writerBrief(
  kind: ReportKind,
  start: Date,
  end: Date,
  stats: ReportStats,
  settings: ReportSettings,
  results: Map<string, string>,
): string {
  const jiraLink = settings.jiraUrl
    ? `Write each Jira key as a Markdown link, e.g. [KEY-1](${settings.jiraUrl}KEY-1).`
    : 'Mention Jira keys as plain text.';
  return [
    `The hub closed the ${kind} report for ${start.toLocaleString()} to ${end.toLocaleString()}.`,
    'Your reply to this message is the report itself, the first thing the user reads. Write it in the language the user reads, for a manager who does not read code. Use these Markdown headings, in order, and leave out a section that would be empty:',
    '1. Summary: two or three sentences on how the period went.',
    '2. Done: grouped by product area or feature (e.g. ordering, family accounts, admin), say what users or the team can now do that they could not before. Mark bug fixes as such.',
    '3. In progress: what is being built and its next step.',
    '4. Blocked or needs your decision: what is stuck, on whom, and what the user must decide.',
    '5. Risks and next steps.',
    `Do not use hub task keys (T-123), internal spec or step codes, file paths or code names. Name the Jira issue when a task has one. ${jiraLink}`,
    'Leave out routine checks (keep-busy, smoke tests, sweeps) unless they found a problem.',
    ...(settings.writerNote.trim() ? [settings.writerNote.trim()] : []),
    '',
    `Done (${stats.done.length}), each with the start of its result:`,
    ...doneLines(stats.done, results),
    `In progress (${stats.inProgress.length}):`,
    ...taskLines(stats.inProgress),
    `Blocked (${stats.blocked.length}):`,
    ...taskLines(stats.blocked),
    `Waiting for the user's review (${stats.review.length}):`,
    ...taskLines(stats.review),
    `Open questions to the user: ${stats.questions.length}`,
    `New tasks: ${stats.createdCount}`,
  ].join('\n');
}

/** Close a report now. Returns null when the kind has no period (a sprint report without a sprint start). */
export function writeReport(ws: Workspace, kind: ReportKind, at = new Date(), options = { skipIfQuiet: false }) {
  const settings = ws.settings.reports;
  const period = reportPeriod(kind, settings, at);
  if (!period) return null;
  const stats = reportStats(ws.id, period.start, period.end, parseJiraProjects(settings.jiraProjects) ?? []);
  if (options.skipIfQuiet && !hasActivity(stats)) return null;
  const writer = settings.writerId ? getAgent(settings.writerId) : undefined;
  const writerId = writer?.workspaceId === ws.id ? writer.id : null;
  const report = createReport({
    workspaceId: ws.id,
    kind,
    periodStart: period.start.toISOString(),
    periodEnd: period.end.toISOString(),
    stats,
    writerId,
    requestId: null,
  });
  if (writerId) {
    // Urgent puts it first in the writer's batch, so its reply is tied to this request.
    const request = createMessage({
      workspaceId: ws.id,
      fromId: HUB_ID,
      toId: writerId,
      act: ACT.request,
      subject: `Report: ${kind} ${period.end.toLocaleDateString()}`,
      body: writerBrief(kind, period.start, period.end, stats, settings, doneResults(stats)),
      urgent: true,
    });
    setReportRequest(report.id, request.id);
    report.requestId = request.id;
    emit({ type: 'message', workspaceId: ws.id, id: request.id });
  }
  emit({ type: 'report', workspaceId: ws.id, id: report.id });
  return report;
}

/** Close the reports scheduled for this minute, once each. Quiet days get no daily report. */
export function tickReports(at = new Date()): void {
  const minuteStart = new Date(at);
  minuteStart.setSeconds(0, 0);
  for (const ws of listWorkspaces()) {
    for (const kind of dueReportKinds(ws.settings.reports, at)) {
      if (hasReportSince(ws.id, kind, minuteStart.toISOString())) continue;
      try {
        writeReport(ws, kind, at, { skipIfQuiet: kind === REPORT_KIND.daily });
      } catch (err) {
        console.error(`report ${kind} failed for ${ws.name}`, err);
      }
    }
  }
}
