import { useState } from 'react';
import { CalendarClock, Clock3, PenLine, Pencil, Play, Plus, Workflow as WorkflowIcon } from 'lucide-react';
import { useHub } from '@/lib/hub';
import { api, TRIGGER_KIND, type Workflow, type WorkflowInput } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { i18n, t } from '@/lib/i18n';
import { Empty, PageHeading, SectionTitle, uid } from '@/components/shared';
import { WorkflowEditor } from './WorkflowEditor';

function createWorkflowTemplates() {
  return [
    {
      name: t('workflows.fixFeature'),
      description: t('workflows.fixFeatureDescription'),
      steps: [t('workflows.implementFeature'), t('workflows.reviewChanges')],
      approval: 2,
      assignments: [0, 1],
      icon: PenLine,
    },
    {
      name: t('workflows.recurringReport'),
      description: t('workflows.recurringReportDescription'),
      steps: [t('workflows.collectData'), t('workflows.writeReport'), t('workflows.reviewReport')],
      approval: 2,
      cron: '0 9 * * 1',
      icon: CalendarClock,
    },
  ];
}

type WorkflowTemplate = ReturnType<typeof createWorkflowTemplates>[number] & { assignments?: (number | null)[] };

/** Form values for a new workflow: blank, or prefilled from a template. */
function draftWorkflow(agentIds: string[], template?: WorkflowTemplate): WorkflowInput {
  if (!template) {
    return {
      name: '',
      description: '',
      steps: [
        {
          id: uid(),
          name: t('workflows.step1'),
          agentId: agentIds[0] ?? null,
          instruction: '',
          approval: false,
          onReject: null,
        },
      ],
      trigger: {
        kind: TRIGGER_KIND.manual,
        cron: '0 9 * * 1',
        title: t('tasks.dateTitle', { date: '{date}' }),
        body: '',
      },
      enabled: true,
    };
  }
  return {
    name: template.name,
    description: template.description,
    steps: template.steps.map((name, i) => ({
      id: uid(),
      name,
      agentId: template.assignments ? (agentIds[template.assignments[i] ?? -1] ?? null) : (agentIds[i] ?? null),
      instruction: t('workflows.completedStep', { name }),
      approval: i + 1 === template.approval,
      onReject: null,
    })),
    trigger: {
      kind: template.cron ? TRIGGER_KIND.schedule : TRIGGER_KIND.manual,
      cron: template.cron || '0 9 * * 1',
      title: `${template.name} · {date}`,
      body: '',
    },
    enabled: true,
  };
}

export function WorkflowsPage() {
  const h = useHub();
  const [editing, setEditing] = useState<{ id: string | null; initial: WorkflowInput } | null>(null);
  const agentIds = h.agents.map((a) => a.id);
  const init = (w?: Workflow, template?: WorkflowTemplate) =>
    setEditing(
      w
        ? {
            id: w.id,
            initial: {
              name: w.name,
              description: w.description,
              steps: w.steps,
              trigger: w.trigger,
              enabled: w.enabled,
            },
          }
        : { id: null, initial: draftWorkflow(agentIds, template) },
    );
  if (editing) return <WorkflowEditor id={editing.id} initial={editing.initial} close={() => setEditing(null)} />;
  return (
    <>
      <PageHeading
        title={t('workflows.title')}
        subtitle={t('workflows.description')}
        action={
          <Button onClick={() => init()}>
            <Plus />
            {t('workflows.newWorkflow')}
          </Button>
        }
      />
      <p className="-mt-3 mb-6 max-w-3xl text-sm/6 text-muted-foreground">{t('workflows.whenToUse')}</p>
      <SectionTitle className="mb-3">{t('workflows.startFromATemplate')}</SectionTitle>
      <div className="mb-7 grid gap-3 md:grid-cols-3">
        {createWorkflowTemplates().map((x) => (
          <Card key={x.name} className="items-start gap-0 p-4">
            <div className="mb-3 grid size-9 place-items-center rounded-lg bg-primary/15 text-primary-ink [&_svg]:size-4.5">
              <x.icon />
            </div>
            <div className="font-medium">{x.name}</div>
            <p className="mt-1 min-h-10 text-sm text-muted-foreground">{x.description}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => init(undefined, x)}>
              {t('workflows.useTemplate')}
            </Button>
          </Card>
        ))}
      </div>
      <SectionTitle className="mb-3">
        {t('workflows.yourWorkflows')} <span className="text-muted-foreground">{h.workflows.length}</span>
      </SectionTitle>
      {h.workflows.length === 0 ? (
        <Empty icon={<WorkflowIcon />} title={t('workflows.noWorkflowsYet')} body={t('workflows.emptyDescription')} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {h.workflows.map((w) => (
            <Card key={w.id} className="gap-0 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 wrap-anywhere">
                  <div className="font-medium">{w.name}</div>
                  <p className="mt-1 text-sm text-muted-foreground">{w.description}</p>
                </div>
                <Badge variant={w.enabled ? 'success' : 'outline'}>
                  {w.enabled ? t('workflows.enabled') : t('workflows.disabled')}
                </Badge>
              </div>
              <ol className="my-4 grid gap-2" aria-label={t('workflows.stepList')}>
                {w.steps.map((step, index) => (
                  <li key={step.id} className="flex gap-3 border-l pl-3">
                    <Badge variant="outline">{index + 1}</Badge>
                    <div className="min-w-0">
                      <p className="font-medium">{step.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {t('workflows.runsBy', {
                          name: step.agentId ? (h.agentById(step.agentId)?.name ?? t('common.you')) : t('common.you'),
                        })}
                      </p>
                      {step.approval && <p className="text-xs text-primary-ink">{t('workflows.youApproveAfter')}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-auto flex items-center justify-between border-t pt-3">
                <span className="text-xs text-muted-foreground">
                  <Clock3 className="mr-1 inline size-3.5" />
                  {w.trigger.kind === TRIGGER_KIND.manual ? t('workflows.manual') : w.trigger.cron}
                </span>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => init(w)}>
                    <Pencil />
                    {t('common.edit')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      h.attempt(
                        () =>
                          api.runWorkflow(
                            w.id,
                            w.trigger.title.replace(
                              '{date}',
                              new Date().toLocaleDateString(i18n.resolvedLanguage || 'en'),
                            ),
                            w.trigger.body,
                          ),
                        t('workflows.workflowStarted'),
                      )
                    }
                  >
                    <Play />
                    {t('workflows.runNow')}
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
