import { REPORT_KINDS, type ReportKind } from '../../shared/contracts.ts';
import { HttpError } from '../http/errors.ts';
import { body, str } from '../http/request.ts';
import { needWorkspace } from '../api/validation.ts';
import { deleteReport, getReport, listReports } from '../db.ts';
import { writeReport } from '../reports.ts';
import { tick } from '../bus.ts';
import { emit } from '../events.ts';
import { on } from '../http/router.ts';

on('GET', '/api/workspaces/:ws/reports', (_q, _r, p) => listReports(needWorkspace(p.ws!).id));

/** Close a report for the current period now, e.g. to see where today stands. */
on('POST', '/api/workspaces/:ws/reports', async (req, _r, p) => {
  const ws = needWorkspace(p.ws!);
  const kind = str((await body(req)).kind);
  if (!REPORT_KINDS.includes(kind as ReportKind)) throw new HttpError(400, 'errors.reportKindInvalid');
  const report = writeReport(ws, kind as ReportKind);
  if (!report) throw new HttpError(400, 'errors.sprintStartRequired');
  tick();
  return report;
});

on('DELETE', '/api/reports/:id', (_q, _r, p) => {
  const report = getReport(p.id!);
  if (!report) throw new HttpError(404, 'errors.reportNotFound');
  deleteReport(report.id);
  emit({ type: 'report', workspaceId: report.workspaceId, id: report.id });
  return { ok: true };
});
