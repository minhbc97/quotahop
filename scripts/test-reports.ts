/** Report periods, schedules, stats and the writer's summary, with no model calls. */
import {
  ACT,
  DEFAULT_REPORT_SETTINGS,
  ENGINE,
  ISOLATION,
  MESSAGE_STATUS,
  TASK_STATUS,
  USER_ID,
} from '../src/shared/contracts.ts';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const dataDir = resolve('data/test-reports');
rmSync(dataDir, { recursive: true, force: true });
process.env.HUB_DATA = dataDir;

const db = await import('../src/server/db.ts');
const reports = await import('../src/server/reports.ts');
const validation = await import('../src/server/api/validation.ts');

// Periods and schedule, in local time.
const sprint = { ...DEFAULT_REPORT_SETTINGS, sprintStart: '2026-12-01', sprintDays: 14 };
const at = new Date(2026, 11, 14, 14, 0);
assert.deepEqual(reports.reportPeriod('daily', sprint, at)?.start, new Date(2026, 11, 14));
assert.deepEqual(reports.reportPeriod('monthly', sprint, at)?.start, new Date(2026, 11, 1));
assert.deepEqual(reports.reportPeriod('sprint', sprint, at)?.start, new Date(2026, 11, 1));
assert.deepEqual(reports.reportPeriod('sprint', sprint, new Date(2026, 11, 15, 9))?.start, new Date(2026, 11, 15));
assert.equal(reports.reportPeriod('sprint', sprint, new Date(2026, 10, 30)), null, 'before the first sprint');
assert.equal(reports.reportPeriod('sprint', DEFAULT_REPORT_SETTINGS, at), null, 'no sprint start');
assert.equal(reports.parseDay('2026-02-30'), null);

const all = { ...sprint, time: '14:00', scheduled: { daily: true, sprint: true, monthly: true } };
assert.deepEqual(reports.dueReportKinds(all, at), ['daily', 'sprint'], 'Dec 14 ends the first sprint');
assert.deepEqual(reports.dueReportKinds(all, new Date(2026, 11, 31, 14, 0)), ['daily', 'monthly']);
assert.deepEqual(reports.dueReportKinds(all, new Date(2026, 11, 14, 14, 1)), [], 'only at the closing minute');
assert.deepEqual(
  reports.dueReportKinds({ ...all, scheduled: { daily: false, sprint: false, monthly: false } }, at),
  [],
);

// Stats, writer request and summary.
const ws = db.createWorkspace({ name: 'reports' });
const pm = db.createAgent({
  workspaceId: ws.id,
  name: 'pm',
  engine: ENGINE.custom,
  isolation: ISOLATION.custom,
  cwd: dataDir,
});
const done = db.createTask({ workspaceId: ws.id, title: 'Ship login' });
db.updateTask(done.id, { status: TASK_STATUS.done, result: 'Login shipped for SCRUM-7.' });
const stuck = db.createTask({ workspaceId: ws.id, title: 'Fix cart' });
db.updateTask(stuck.id, { status: TASK_STATUS.blocked, waitingReason: 'needs API key' });
db.createMessage({
  workspaceId: ws.id,
  fromId: pm.id,
  toId: USER_ID,
  act: ACT.needsHuman,
  body: 'Merge?',
  status: MESSAGE_STATUS.held,
});

// An open question stays listed for the inbox however much mail came after it.
db.createMessage({ workspaceId: ws.id, fromId: pm.id, toId: USER_ID, act: ACT.inform, body: 'later' });
assert.ok(db.listMessages(ws.id, 1).some((m) => m.body === 'Merge?'));
assert.equal(db.listMessages(ws.id, 1).length, 2);

const settingsError = (reportsInput: unknown) => {
  try {
    validation.settingsFields({ reports: reportsInput }, ws.id);
    return '';
  } catch (error) {
    return (error as { key?: string }).key ?? '';
  }
};
assert.equal(settingsError({ ...all, writerId: pm.id }), '');
assert.equal(settingsError({ ...all, time: '25:00' }), 'errors.reportTimeInvalid');
assert.equal(settingsError({ ...all, sprintStart: '' }), 'errors.sprintStartRequired');
assert.equal(settingsError({ ...all, writerId: 'nobody' }), 'errors.reportWriterInvalid');
assert.equal(settingsError({ ...all, sprintDays: 0 }), 'errors.settingOutOfRange');
assert.equal(settingsError({ ...all, jiraProjects: 'SCRUM' }), 'errors.jiraUrlRequired');
assert.equal(settingsError({ ...all, jiraUrl: 'acme/browse/' }), 'errors.jiraUrlInvalid');
assert.equal(
  settingsError({ ...all, jiraUrl: 'https://acme.atlassian.net/browse/', jiraProjects: 'S-1' }),
  'errors.jiraProjectsInvalid',
);
assert.deepEqual(reports.parseJiraProjects(' scrum, OPS ,'), ['SCRUM', 'OPS']);

// Jira keys: the title and result name the issue; the body only counts without them.
const jira = ['SCRUM'];
assert.deepEqual(reports.jiraKeysOf({ title: 'SCRUM-12 fix', body: 'see SCRUM-9', result: 'done, SCRUM-12' }, jira), [
  'SCRUM-12',
]);
assert.deepEqual(reports.jiraKeysOf({ title: 'fix', body: 'see SCRUM-9', result: '' }, jira), ['SCRUM-9']);
assert.deepEqual(reports.jiraKeysOf({ title: 'S6-05 XSCRUM-1', body: '', result: '' }, jira), []);
assert.deepEqual(reports.jiraKeysOf({ title: 'SCRUM-1', body: '', result: '' }, []), []);

db.updateWorkspace(ws.id, {
  settings: {
    ...ws.settings,
    reports: {
      ...all,
      writerId: pm.id,
      writerNote: 'Mention Jira keys.',
      jiraUrl: 'https://acme.atlassian.net/browse/',
      jiraProjects: 'SCRUM',
    },
  },
});
const report = reports.writeReport(db.getWorkspace(ws.id)!, 'daily', new Date(Date.now() + 1000));
assert.ok(report);
assert.deepEqual(
  report.stats.done.map((task) => task.id),
  [done.id],
);
assert.deepEqual(
  report.stats.blocked.map((task) => task.waitingReason),
  ['needs API key'],
);
assert.equal(report.stats.questions.length, 1);
assert.equal(report.stats.createdCount, 2);
const request = db.getMessage(report.requestId!);
assert.equal(request?.toId, pm.id);
assert.ok(request?.urgent && request.body.includes('Mention Jira keys.') && request.body.includes('Ship login'));
assert.deepEqual(report.stats.done[0]?.jiraKeys, ['SCRUM-7']);
assert.ok(
  request.body.includes('Login shipped for SCRUM-7.') && request.body.includes('https://acme.atlassian.net/browse/'),
);

assert.equal(db.listReports(ws.id)[0]?.summary, '', 'no summary before the writer answers');
db.createMessage({
  workspaceId: ws.id,
  fromId: pm.id,
  toId: USER_ID,
  act: ACT.reply,
  body: 'ok',
  parentId: request.id,
});
db.createMessage({
  workspaceId: ws.id,
  fromId: pm.id,
  toId: USER_ID,
  act: ACT.inform,
  body: 'Login shipped; cart waits on a key.',
  parentId: request.id,
});
assert.equal(db.listReports(ws.id)[0]?.summary, 'Login shipped; cart waits on a key.', 'the fullest answer wins');

// A quiet day gets no scheduled daily report; one per closing minute.
const quiet = db.createWorkspace({ name: 'quiet' });
assert.equal(reports.writeReport(quiet, 'daily', new Date(), { skipIfQuiet: true }), null);
const closing = new Date(Date.now() + 120_000);
closing.setSeconds(0, 0);
db.updateWorkspace(ws.id, {
  settings: {
    ...ws.settings,
    reports: {
      ...all,
      time: `${String(closing.getHours()).padStart(2, '0')}:${String(closing.getMinutes()).padStart(2, '0')}`,
      scheduled: { daily: true, sprint: false, monthly: false },
    },
  },
});
const before = db.listReports(ws.id).length;
reports.tickReports(closing);
reports.tickReports(new Date(closing.getTime() + 20_000));
assert.equal(db.listReports(ws.id).length, before + 1);

console.log('reports test: PASS');
