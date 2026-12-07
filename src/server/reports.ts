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

export const isReportTime = (time: string) => TIME_PATTERN.test(time);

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

const toReportTask = (task: Task): ReportTask => ({
  id: task.id,
  key: task.key,
  title: task.title,
  assigneeId: task.assigneeId,
  waitingReason: task.waitingReason,
});

export function reportStats(workspaceId: string, start: Date, end: Date): ReportStats {
  const [from, to] = [start.toISOString(), end.toISOString()];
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

const taskLines = (tasks: ReportTask[]) =>
  tasks.length
    ? tasks.map((task) => `  - ${task.key} ${task.title}${task.waitingReason ? ` (${task.waitingReason})` : ''}`)
    : ['  - none'];

/** The brief the writer gets: the numbers, so it needs no lookups, and what the summary should say. */
function writerBrief(kind: ReportKind, start: Date, end: Date, stats: ReportStats, note: string): string {
  return [
    `The hub closed the ${kind} report for ${start.toLocaleString()} to ${end.toLocaleString()}. Its numbers already show on the Reports page.`,
    'Write the summary that goes with them as your reply to this message, in the language the user reads. Cover what got done and why it matters, what is still open and its next step, what is blocked and on whom, what the user must decide, and risks for the next period. Keep it short and plain; do not repeat the lists below.',
    ...(note.trim() ? [note.trim()] : []),
    '',
    `Done (${stats.done.length}):`,
    ...taskLines(stats.done),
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
  const stats = reportStats(ws.id, period.start, period.end);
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
      body: writerBrief(kind, period.start, period.end, stats, settings.writerNote),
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
