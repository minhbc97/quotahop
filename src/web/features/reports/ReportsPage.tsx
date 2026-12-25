import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Ban,
  ChevronDown,
  CircleCheck,
  CircleDot,
  Bug,
  Coins,
  ExternalLink,
  Eye,
  FileChartColumn,
  MessageCircleQuestion,
  Plus,
  Repeat,
  Settings2,
  Trash2,
} from 'lucide-react';
import { useHub } from '@/lib/hub';
import {
  api,
  MESSAGE_STATUS,
  REPORT_KIND,
  REPORT_KINDS,
  type Report,
  type ReportKind,
  type ReportQuestion,
  type ReportTask,
} from '@/lib/api';
import { qk } from '@/lib/query';
import { i18n, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Markdown } from '@/components/Markdown';
import { AgentAvatar, ConfirmButton, Empty, PageHeading, SectionTitle } from '@/components/shared';
import { ReportSettingsDialog } from './ReportSettingsDialog';

const ALL = 'all';
const SEEN_KEY_PREFIX = 'agent-hub.reports-seen.';

function readSeen(wsId: string): string {
  try {
    return localStorage.getItem(SEEN_KEY_PREFIX + wsId) ?? '';
  } catch {
    return '';
  }
}

function writeSeen(wsId: string, createdAt: string) {
  try {
    localStorage.setItem(SEEN_KEY_PREFIX + wsId, createdAt);
  } catch {
    // Private mode: the badge just stays until reload.
  }
}

function useReports() {
  const h = useHub();
  const wsId = h.ws?.id ?? '';
  return useQuery({
    queryKey: qk.reports(wsId),
    queryFn: () => api.reports(wsId),
    enabled: !!wsId,
    staleTime: Infinity,
  });
}

/** Reports closed since the user last opened the page, for the sidebar badge. */
export function useUnseenReportCount(): number {
  const h = useHub();
  const reports = useReports().data ?? [];
  const seen = h.ws ? readSeen(h.ws.id) : '';
  return reports.filter((r) => r.createdAt > seen).length;
}

const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString(i18n.resolvedLanguage || 'en', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
const timeText = (iso: string) =>
  new Date(iso).toLocaleString(i18n.resolvedLanguage || 'en', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

function periodText(report: Report): string {
  const end = dateText(report.periodEnd);
  return report.kind === REPORT_KIND.daily ? end : `${dateText(report.periodStart)} – ${end}`;
}

interface ReportActions {
  openTask: (taskId: string) => void;
  openNeeds: () => void;
}

export function ReportsPage(actions: ReportActions) {
  const h = useHub();
  const query = useReports();
  const reports = useMemo(() => query.data ?? [], [query.data]);
  const [kind, setKind] = useState<string>(ALL);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const visible = kind === ALL ? reports : reports.filter((r) => r.kind === kind);
  const selected = visible.find((r) => r.id === selectedId) ?? visible[0];
  const wsId = h.ws?.id ?? '';
  const newest = reports[0]?.createdAt ?? '';
  useEffect(() => {
    if (wsId && newest) writeSeen(wsId, newest);
  }, [wsId, newest]);
  const create = async (reportKind: ReportKind) => {
    const report = await h.attempt(() => api.createReport(wsId, reportKind), t('reports.created'));
    if (report) {
      setKind(ALL);
      setSelectedId(report.id);
    }
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeading
        title={t('reports.title')}
        subtitle={t('reports.subtitle')}
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setSettingsOpen(true)}>
              <Settings2 />
              {t('reports.settings')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>
                  <Plus />
                  {t('reports.createNow')}
                  <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {REPORT_KINDS.map((k) => (
                  <DropdownMenuItem key={k} onSelect={() => void create(k)}>
                    {t(`reports.kind.${k}`)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />
      <ReportSettingsDialog open={isSettingsOpen} onOpenChange={setSettingsOpen} />
      {reports.length === 0 ? (
        <Empty icon={<FileChartColumn />} title={t('reports.emptyTitle')} body={t('reports.emptyBody')} />
      ) : (
        <div className="grid min-h-0 flex-1 gap-6 lg:grid-cols-[18rem_1fr]">
          <div className="grid content-start gap-3">
            <Tabs value={kind} onValueChange={setKind}>
              <TabsList className="w-full">
                <TabsTrigger value={ALL}>{t('reports.all')}</TabsTrigger>
                {REPORT_KINDS.map((k) => (
                  <TabsTrigger key={k} value={k}>
                    {t(`reports.kind.${k}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <nav className="grid gap-1" aria-label={t('reports.list')}>
              {visible.map((r) => (
                <Button
                  key={r.id}
                  variant={r.id === selected?.id ? 'secondary' : 'ghost'}
                  className="h-auto justify-start py-2 text-left"
                  aria-current={r.id === selected?.id ? 'true' : undefined}
                  onClick={() => setSelectedId(r.id)}
                >
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="flex items-center gap-2">
                      <span className="font-medium">{t(`reports.kind.${r.kind}`)}</span>
                      <span className="truncate text-muted-foreground">{periodText(r)}</span>
                    </span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {t('reports.doneCount', { count: r.stats.done.length })} ·{' '}
                      {t('reports.blockedCount', { count: r.stats.blocked.length })}
                    </span>
                  </span>
                </Button>
              ))}
              {visible.length === 0 && <p className="px-3 text-sm text-muted-foreground">{t('reports.noneOfKind')}</p>}
            </nav>
          </div>
          {selected && <ReportView report={selected} {...actions} />}
        </div>
      )}
    </div>
  );
}

function ReportView({ report, openTask, openNeeds }: { report: Report } & ReportActions) {
  const h = useHub();
  const { stats } = report;
  const turns = stats.agents.reduce((sum, a) => sum + a.turns, 0);
  const cost = stats.agents.reduce((sum, a) => sum + a.costUsd, 0);
  const writer = h.agentById(report.writerId);
  const tiles = [
    { label: t('reports.done'), value: stats.done.length, icon: CircleCheck, tone: 'text-success' },
    { label: t('reports.inProgress'), value: stats.inProgress.length, icon: CircleDot, tone: 'text-primary-ink' },
    { label: t('reports.blocked'), value: stats.blocked.length, icon: Ban, tone: 'text-destructive' },
    { label: t('reports.review'), value: stats.review.length, icon: Eye, tone: 'text-warning' },
    { label: t('reports.questions'), value: stats.questions.length, icon: MessageCircleQuestion, tone: 'text-warning' },
    { label: t('reports.turns'), value: turns, icon: Repeat, tone: 'text-muted-foreground' },
    { label: t('reports.cost'), value: `$${cost.toFixed(2)}`, icon: Coins, tone: 'text-muted-foreground' },
  ];
  return (
    <article className="grid min-w-0 grid-cols-1 content-start gap-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold">
            {t(`reports.heading.${report.kind}`, { period: periodText(report) })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('reports.closedAt', { time: timeText(report.createdAt), created: stats.createdCount })}
          </p>
        </div>
        <ConfirmButton
          title={t('reports.deleteTitle')}
          description={t('reports.deleteDescription')}
          onConfirm={() => void h.attempt(() => api.deleteReport(report.id), t('reports.deleted'))}
        >
          <Trash2 />
          {t('common.delete')}
        </ConfirmButton>
      </header>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {tiles.map(({ label, value, icon: Icon, tone }) => (
          <Card key={label} className="gap-1 p-4">
            <Icon className={cn('size-4', tone)} aria-hidden />
            <span className="text-2xl font-semibold tabular-nums">{value}</span>
            <span className="text-xs text-muted-foreground">{label}</span>
          </Card>
        ))}
      </div>
      <Card className="gap-3 p-5">
        <div className="flex items-center gap-2">
          {writer && <AgentAvatar agent={writer} size={24} />}
          <SectionTitle>{writer ? t('reports.summaryBy', { name: writer.name }) : t('reports.summary')}</SectionTitle>
        </div>
        {report.summary ? (
          <Markdown text={report.summary} className="text-base/7" />
        ) : (
          <p className="text-sm text-muted-foreground">
            {writer ? t('reports.summaryPending', { name: writer.name }) : t('reports.noWriter')}
          </p>
        )}
      </Card>
      <JiraSection tasks={stats.done} openTask={openTask} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <QuestionSection questions={stats.questions} openNeeds={openNeeds} />
        <TaskSection
          title={t('reports.blocked')}
          tasks={stats.blocked}
          empty={t('reports.noneBlocked')}
          openTask={openTask}
          showReason
        />
        <TaskSection
          title={t('reports.review')}
          tasks={stats.review}
          empty={t('reports.noneReview')}
          openTask={openTask}
        />
      </div>
      <Collapsible className="grid gap-4">
        <CollapsibleTrigger asChild>
          <Button variant="outline" className="group w-fit">
            <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" />
            {t('reports.details', { done: stats.done.length, inProgress: stats.inProgress.length })}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="grid grid-cols-1 gap-6">
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <TaskSection
              title={t('reports.done')}
              tasks={stats.done}
              empty={t('reports.noneDone')}
              openTask={openTask}
            />
            <TaskSection
              title={t('reports.inProgress')}
              tasks={stats.inProgress}
              empty={t('reports.noneInProgress')}
              openTask={openTask}
            />
          </div>
          <section className="grid gap-3">
            <SectionTitle>{t('reports.byAgent')}</SectionTitle>
            {stats.agents.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('reports.noTurns')}</p>
            ) : (
              <Card className="gap-0 p-0">
                <ul className="divide-y">
                  {stats.agents.map((a) => {
                    const agent = h.agentById(a.agentId);
                    return (
                      <li key={a.agentId} className="flex items-center gap-3 px-4 py-3 text-sm">
                        {agent && <AgentAvatar agent={agent} size={24} />}
                        <span className="min-w-0 flex-1 truncate font-medium">{agent?.name ?? a.agentId}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {t('reports.turnsCount', { count: a.turns })}
                        </span>
                        {a.failedTurns > 0 && (
                          <Badge variant="destructive">{t('reports.failedCount', { count: a.failedTurns })}</Badge>
                        )}
                        <span className="w-28 text-right text-muted-foreground tabular-nums">
                          {t('reports.tokens', { amount: a.tokens.toLocaleString() })}
                        </span>
                        <span className="w-16 text-right tabular-nums">${a.costUsd.toFixed(2)}</span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
          </section>
        </CollapsibleContent>
      </Collapsible>
    </article>
  );
}

/** Without leading tags ("[BUG][P2]") and codes ("SCRUM-12", "S10-05-02"): the row shows the Jira key as a link. */
const plainTitle = (title: string) => title.replace(/^(\s*(\[[^\]]*\]|[A-Z][A-Z0-9_]*(-\d+)+))+\s*:?\s*/, '');
const isBug = (title: string) => /\bBUG\b/i.test(title);

function JiraSection({ tasks, openTask }: { tasks: ReportTask[]; openTask: (taskId: string) => void }) {
  const h = useHub();
  const { jiraUrl, jiraProjects } = h.ws?.settings.reports ?? { jiraUrl: '', jiraProjects: '' };
  const jiraTasks = tasks.filter((task) => task.jiraKeys?.length);
  return (
    <section className="grid grid-cols-1 content-start gap-3">
      <SectionTitle>
        {t('reports.jiraDone')} <span className="font-normal text-muted-foreground">({jiraTasks.length})</span>
      </SectionTitle>
      {jiraTasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {jiraProjects ? t('reports.noneJira') : t('reports.jiraNotSet')}
        </p>
      ) : (
        <Card className="gap-0 p-0">
          <ul className="divide-y">
            {jiraTasks.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
                {task.jiraKeys?.map((key) =>
                  jiraUrl ? (
                    <Button key={key} variant="outline" size="sm" asChild>
                      <a href={jiraUrl + key} target="_blank" rel="noreferrer">
                        {key}
                        <ExternalLink />
                      </a>
                    </Button>
                  ) : (
                    <Badge key={key} variant="outline">
                      {key}
                    </Badge>
                  ),
                )}
                {isBug(task.title) && (
                  <Badge variant="destructive">
                    <Bug />
                    {t('reports.bug')}
                  </Badge>
                )}
                <Button
                  variant="link"
                  className="h-auto min-w-0 flex-1 justify-start p-0 text-left font-normal whitespace-normal text-foreground"
                  disabled={!h.tasks.some((x) => x.id === task.id)}
                  onClick={() => openTask(task.id)}
                >
                  {plainTitle(task.title)}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

function TaskSection({
  title,
  tasks,
  empty,
  openTask,
  showReason = false,
}: {
  title: string;
  tasks: ReportTask[];
  empty: string;
  openTask: (taskId: string) => void;
  showReason?: boolean;
}) {
  const h = useHub();
  return (
    <section className="grid grid-cols-1 content-start gap-3">
      <SectionTitle>
        {title} <span className="font-normal text-muted-foreground">({tasks.length})</span>
      </SectionTitle>
      {tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {tasks.map((task) => {
            const assignee = h.agentById(task.assigneeId);
            return (
              <li key={task.id}>
                {/* A report outlives its tasks; a deleted one has nothing to open. */}
                <Button
                  variant="outline"
                  className="h-auto w-full justify-start p-3 text-left font-normal whitespace-normal"
                  disabled={!h.tasks.some((x) => x.id === task.id)}
                  onClick={() => openTask(task.id)}
                >
                  <span className="grid min-w-0 flex-1 gap-1.5">
                    <span className="flex items-start gap-2">
                      <Badge variant="outline">{task.key}</Badge>
                      <span className="line-clamp-2 min-w-0 flex-1 font-medium">{task.title}</span>
                      {assignee && <AgentAvatar agent={assignee} size={20} />}
                    </span>
                    {showReason && task.waitingReason && (
                      <span className="text-xs text-muted-foreground">{task.waitingReason}</span>
                    )}
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function QuestionSection({ questions, openNeeds }: { questions: ReportQuestion[]; openNeeds: () => void }) {
  const h = useHub();
  return (
    <section className="grid grid-cols-1 content-start gap-3">
      <SectionTitle>
        {t('reports.questions')} <span className="font-normal text-muted-foreground">({questions.length})</span>
      </SectionTitle>
      {questions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('reports.noneQuestions')}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {questions.map((q) => {
            // The report is a snapshot; the hub keeps every held message loaded, so a missing one was answered.
            const isOpen = h.messages.some((m) => m.id === q.id && m.status === MESSAGE_STATUS.held);
            const sender = h.agentById(q.fromId);
            return (
              <li key={q.id} className="grid gap-1.5 rounded-lg border p-3 text-sm">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {sender && <AgentAvatar agent={sender} size={20} />}
                  <span className="font-medium text-foreground">{sender?.name ?? q.fromId}</span>
                  <span className="flex-1">{timeText(q.createdAt)}</span>
                  {isOpen ? (
                    <Button size="sm" onClick={openNeeds}>
                      <MessageCircleQuestion />
                      {t('reports.answer')}
                    </Button>
                  ) : (
                    <Badge variant="secondary">
                      <CircleCheck />
                      {t('reports.answered')}
                    </Badge>
                  )}
                </div>
                {q.subject && <p className="font-medium">{q.subject}</p>}
                <p className="line-clamp-3 text-muted-foreground">{q.body}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
