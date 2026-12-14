import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FolderField } from '@/components/shared';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { api, ENGINE, FALLBACK_ENGINES, type Engine, type EngineDefaults } from '@/lib/api';
import { useHub } from '@/lib/hub';
import { t } from '@/lib/i18n';
import { qk } from '@/lib/query';

const ROLE_TEMPLATES = ['developer', 'reviewer', 'tester'] as const;
type TeammateRole = (typeof ROLE_TEMPLATES)[number];

export function FirstRunWizard({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (agentId: string) => void;
}) {
  useTranslation();
  const h = useHub();
  const ws = h.ws;
  const [step, setStep] = useState(0);
  const [defaults, setDefaults] = useState<EngineDefaults>(
    ws?.settings.engineDefaults ?? {
      engine: ENGINE.claude,
      model: '',
      command: 'claude',
      extraArgs: '--permission-mode acceptEdits',
      fallbackEngine: null,
      fallbackModel: '',
      fallbackExtraArgs: '',
    },
  );
  const [project, setProject] = useState({
    name: ws?.name ?? '',
    repoPath: ws?.repoPath ?? '',
    worktreesDir: ws?.worktreesDir ?? '',
  });
  const [leadName, setLeadName] = useState('PM');
  const [leadRole, setLeadRole] = useState('planner');
  const [teammates, setTeammates] = useState<TeammateRole[]>([]);
  const [firstRequest, setFirstRequest] = useState('');
  const [leadId, setLeadId] = useState<string | null>(null);
  const statuses = useQuery({ queryKey: qk.engineStatuses, queryFn: () => api.engineStatuses(), enabled: open });
  const engines =
    h.meta?.engines.filter((engine) => engine.id !== ENGINE.custom && engine.id !== ENGINE.openrouter) ?? [];
  const mainEngine = engines.find((engine) => engine.id === defaults.engine);
  const lead = h.agents.find((agent) => agent.isOrchestrator);

  useEffect(() => {
    if (!open || !ws) return;
    setDefaults(ws.settings.engineDefaults);
    setProject({ name: ws.name, repoPath: ws.repoPath, worktreesDir: ws.worktreesDir });
    if (lead) {
      setLeadId(lead.id);
      setLeadName(lead.name);
    }
  }, [open, ws?.id, lead?.id]);

  const saveEngineDefaults = async () => {
    if (!ws || !mainEngine) return false;
    const saved = await h.attempt(() => api.updateWorkspace(ws.id, { settings: { engineDefaults: defaults } }));
    return !!saved;
  };

  const saveProject = async () => {
    if (!ws) return false;
    const saved = await h.attempt(() => api.updateWorkspace(ws.id, project));
    return !!saved;
  };

  const createLead = async () => {
    if (!ws || !project.repoPath.trim()) return false;
    if (!(await saveEngineDefaults()) || !(await saveProject())) return false;
    const agent = await h.attempt(() =>
      api.createAgent(ws.id, {
        name: leadName,
        role: t(`guide.setup.roles.${leadRole}`),
        goal: t(`guide.setup.roleGoals.${leadRole}`),
        engine: defaults.engine,
        model: defaults.model,
        command: defaults.command,
        extraArgs: defaults.extraArgs,
        fallbackEngine: defaults.fallbackEngine,
        fallbackModel: defaults.fallbackModel,
        fallbackExtraArgs: defaults.fallbackExtraArgs,
        isOrchestrator: true,
      }),
    );
    if (!agent) return false;
    setLeadId(agent.id);
    return true;
  };

  const createTeam = async () => {
    if (!ws) return false;
    for (const role of teammates) {
      if (h.agents.some((agent) => agent.name === role)) continue;
      const result = await h.attempt(() =>
        api.createAgent(ws.id, {
          name: role,
          role: t(`guide.setup.team.${role}.role`),
          goal: t(`guide.setup.team.${role}.goal`),
          engine: defaults.engine,
          model: defaults.model,
          command: defaults.command,
          extraArgs: defaults.extraArgs,
          fallbackEngine: defaults.fallbackEngine,
          fallbackModel: defaults.fallbackModel,
          fallbackExtraArgs: defaults.fallbackExtraArgs,
        }),
      );
      if (!result) return false;
    }
    return true;
  };

  const sendFirstRequest = async () => {
    const recipient = leadId ?? lead?.id;
    if (!recipient || !firstRequest.trim()) return;
    if (await h.sendMessage({ to: recipient, body: firstRequest.trim() })) {
      onOpenChange(false);
      onDone(recipient);
    }
  };

  const next = async () => {
    if (step === 1) {
      if (!(await saveEngineDefaults())) return;
    }
    if (step === 2) {
      if (!project.name.trim() || !project.repoPath.trim() || !(await saveProject())) return;
    }
    if (step === 3 && !leadId && !(await createLead())) return;
    if (step === 4 && !(await createTeam())) return;
    setStep((current) => Math.min(5, current + 1));
  };

  if (!ws) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-3rem)] overflow-y-auto sm:max-w-2xl" showCloseButton={!!lead}>
        <DialogHeader>
          <DialogTitle>{t('guide.setup.title')}</DialogTitle>
          <DialogDescription>{t(`guide.setup.steps.${step}`)}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2" aria-label={t('guide.setup.progress')}>
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className={`h-1 flex-1 rounded-full ${index <= step ? 'bg-primary' : 'bg-muted'}`} />
          ))}
        </div>
        {step === 0 && (
          <div className="grid gap-3">
            <h2 className="text-xl font-semibold">{t('guide.setup.welcomeTitle')}</h2>
            <p className="text-sm/6 text-muted-foreground">{t('guide.setup.welcomeDescription')}</p>
          </div>
        )}
        {step === 1 && (
          <div className="grid gap-4">
            <Field label={t('guide.setup.mainEngine')}>
              <Select
                value={defaults.engine}
                onValueChange={(value) => {
                  const engine = engines.find((item) => item.id === value);
                  if (!engine) return;
                  setDefaults((current) => ({
                    ...current,
                    engine: value as Engine,
                    command: engine.defaultCommand,
                    extraArgs: engine.defaultExtraArgs,
                    fallbackEngine: current.fallbackEngine === value ? null : current.fallbackEngine,
                    fallbackModel: current.fallbackEngine === value ? '' : current.fallbackModel,
                    fallbackExtraArgs: current.fallbackEngine === value ? '' : current.fallbackExtraArgs,
                  }));
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {engines.map((engine) => (
                    <SelectItem key={engine.id} value={engine.id}>
                      {engine.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {mainEngine && (
              <div className="rounded-md border bg-muted/30 p-3">
                <p className="font-medium">
                  {mainEngine.label} ·{' '}
                  {statuses.data?.find((status) => status.engine === mainEngine.id)?.installed === true
                    ? t('engines.installed')
                    : t('engines.statusUnknown')}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{t('guide.setup.signInHelp')}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 rounded-sm bg-muted px-2 py-1 font-mono text-sm break-all">
                    {mainEngine.loginCommand ?? t('engines.noSignInCommand')}
                  </code>
                  {mainEngine.loginCommand && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(mainEngine.loginCommand ?? '')
                          .then(() => toast.success(t('engines.copied')))
                      }
                    >
                      <Copy />
                      {t('engines.copy')}
                    </Button>
                  )}
                </div>
              </div>
            )}
            <Field label={t('guide.setup.fallbackEngine')}>
              <Select
                value={defaults.fallbackEngine ?? '__none__'}
                onValueChange={(value) =>
                  setDefaults((current) => ({
                    ...current,
                    fallbackEngine: value === '__none__' ? null : (value as Engine),
                    fallbackExtraArgs: engines.find((engine) => engine.id === value)?.defaultExtraArgs ?? '',
                  }))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t('engines.noFallback')}</SelectItem>
                  {FALLBACK_ENGINES.filter((id) => id !== defaults.engine).map((id) => (
                    <SelectItem key={id} value={id}>
                      {engines.find((engine) => engine.id === id)?.label ?? id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        )}
        {step === 2 && (
          <div className="grid gap-4">
            <Field label={t('workspace.name')} isRequired>
              <Input
                required
                value={project.name}
                onChange={(event) => setProject((current) => ({ ...current, name: event.target.value }))}
              />
            </Field>
            <FolderField
              label={t('workspace.repositoryPath')}
              isRequired
              value={project.repoPath}
              onChange={(repoPath) => setProject((current) => ({ ...current, repoPath }))}
            />
            <FolderField
              label={t('workspace.worktreeDirectory')}
              value={project.worktreesDir}
              onChange={(worktreesDir) => setProject((current) => ({ ...current, worktreesDir }))}
              placeholder={t('guide.setup.worktreeDefault')}
            />
          </div>
        )}
        {step === 3 &&
          (leadId ? (
            <p className="text-sm text-muted-foreground">
              {t('guide.setup.leadExists', { name: lead?.name ?? leadName })}
            </p>
          ) : (
            <div className="grid gap-4">
              <Field label={t('guide.setup.leadName')} isRequired>
                <Input required value={leadName} onChange={(event) => setLeadName(event.target.value)} />
              </Field>
              <Field label={t('guide.setup.leadEngine')}>
                <Input disabled value={mainEngine?.label ?? defaults.engine} />
              </Field>
              <Field label={t('guide.setup.role')}>
                <Select value={leadRole} onValueChange={setLeadRole}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {['planner', 'coordinator'].map((role) => (
                      <SelectItem key={role} value={role}>
                        {t(`guide.setup.roles.${role}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <p className="text-sm text-muted-foreground">{t(`guide.setup.roleGoals.${leadRole}`)}</p>
            </div>
          ))}
        {step === 4 && (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">{t('guide.setup.teamHelp')}</p>
            {ROLE_TEMPLATES.map((role) => (
              <div key={role} className="flex items-center justify-between gap-4 border-b py-3 last:border-0">
                <div>
                  <p className="font-medium">{t(`guide.setup.team.${role}.name`)}</p>
                  <p className="text-sm text-muted-foreground">{t(`guide.setup.team.${role}.goal`)}</p>
                </div>
                <Switch
                  checked={teammates.includes(role)}
                  onCheckedChange={(checked) =>
                    setTeammates((current) => (checked ? [...current, role] : current.filter((item) => item !== role)))
                  }
                  aria-label={t(`guide.setup.team.${role}.name`)}
                />
              </div>
            ))}
          </div>
        )}
        {step === 5 && (
          <Field label={t('guide.setup.firstRequest')} isRequired>
            <Textarea
              required
              autoFocus
              value={firstRequest}
              onChange={(event) => setFirstRequest(event.target.value)}
              placeholder={t('guide.setup.firstRequestPlaceholder')}
              className="min-h-32"
            />
          </Field>
        )}
        <DialogFooter className="flex-wrap">
          {step > 0 && (
            <Button variant="outline" onClick={() => setStep((current) => current - 1)}>
              {t('common.back')}
            </Button>
          )}
          {step === 4 && (
            <Button
              variant="ghost"
              onClick={() => {
                setTeammates([]);
                setStep(5);
              }}
            >
              {t('guide.setup.skipTeam')}
            </Button>
          )}
          {step < 5 ? (
            <Button
              onClick={() => void next()}
              disabled={
                (step === 2 && (!project.name.trim() || !project.repoPath.trim())) || (step === 3 && !leadName.trim())
              }
            >
              {t('common.continue')}
            </Button>
          ) : (
            <Button onClick={() => void sendFirstRequest()} disabled={!firstRequest.trim()}>
              {t('guide.setup.sendToLead')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
