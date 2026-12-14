import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BellRing,
  Bot,
  FolderGit2,
  Gauge,
  Route,
  Search,
  Save,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { PAGE, useHashRoute, useHub } from '@/lib/hub';
import { api, ROUTING, type Routing } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { t } from '@/lib/i18n';
import { NOTIFICATION_KINDS, type NotificationKind } from '@/lib/notifications';
import { setNotificationSettings, useNotificationSettings } from '@/lib/notification-settings';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { ConfirmButton, Field, FolderField, PageHeading, SectionTitle, SwitchField } from '@/components/shared';

export function SettingsPage({ onStartSetup }: { onStartSetup?: () => void }) {
  const h = useHub();
  const [, navigate] = useHashRoute();
  const ws = h.ws;
  const notificationSettings = useNotificationSettings();
  const [notificationDraft, setNotificationDraft] = useState(notificationSettings);
  const supportsNotifications = typeof window !== 'undefined' && 'Notification' in window;
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(() =>
    supportsNotifications ? Notification.permission : 'default',
  );
  const [section, setSection] = useState('workspace');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<{
    name: string;
    repoPath: string;
    worktreesDir: string;
    maxConcurrent: number;
    maxTurnsPerHour: number;
    turnTimeoutMin: number;
    maxHops: number;
    leadBatchSec: number;
    quotaPausePercent: number;
    routing: Routing;
    directPairs: [string, string][];
  }>({
    name: '',
    repoPath: '',
    worktreesDir: '',
    maxConcurrent: 2,
    maxTurnsPerHour: 30,
    turnTimeoutMin: 30,
    maxHops: 8,
    leadBatchSec: 180,
    quotaPausePercent: 100,
    routing: ROUTING.star,
    directPairs: [],
  });
  useEffect(() => {
    if (ws)
      setForm({
        name: ws.name,
        repoPath: ws.repoPath,
        worktreesDir: ws.worktreesDir,
        maxConcurrent: ws.settings.maxConcurrent,
        maxTurnsPerHour: ws.settings.maxTurnsPerHour,
        turnTimeoutMin: ws.settings.turnTimeoutMin,
        maxHops: ws.settings.maxHops,
        leadBatchSec: ws.settings.leadBatchSec,
        quotaPausePercent: ws.settings.quotaPausePercent,
        routing: ws.settings.routing,
        directPairs: ws.settings.directPairs,
      });
  }, [ws]);
  useEffect(() => setNotificationDraft(notificationSettings), [notificationSettings]);
  useEffect(() => {
    if (!supportsNotifications) return;
    const refreshPermission = () => setNotificationPermission(Notification.permission);
    window.addEventListener('focus', refreshPermission);
    return () => window.removeEventListener('focus', refreshPermission);
  }, [supportsNotifications]);

  const requestNotificationPermission = async () => {
    try {
      setNotificationPermission(await Notification.requestPermission());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const sendTestNotification = () => {
    if (!supportsNotifications || Notification.permission !== 'granted') return;
    new Notification(t('notifications.testTitle'), {
      body: t('notifications.testBody'),
      icon: '/agent-hub-mark.svg',
    });
  };
  const saveNotificationDraft = () => {
    setNotificationSettings(notificationDraft);
    toast.success(t('settings.notificationsSaved'));
  };
  if (!ws) return null;
  const movesFolders = form.repoPath !== ws.repoPath || form.worktreesDir !== ws.worktreesDir;
  const searchText = search.trim().toLocaleLowerCase();
  const matches = (group: string, ...labels: string[]) =>
    searchText ? labels.some((label) => t(label).toLocaleLowerCase().includes(searchText)) : section === group;
  const sectionTitle = {
    workspace: t('workspace.workspace'),
    queue: t('settings.queue'),
    routing: t('settings.routing'),
    engines: t('settings.engines'),
    notifications: t('notifications.settingsTitle'),
    setup: t('guide.settingsTitle'),
    danger: t('settings.dangerZone'),
  }[section];
  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <p className="text-xs text-muted-foreground">{t('settings.breadcrumb', { section: sectionTitle })}</p>
          <PageHeading title={t('settings.title')} subtitle={t('settings.description')} />
        </div>
        <Button variant="outline" onClick={onStartSetup}>
          {t('guide.setup.open')}
        </Button>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside className="grid h-fit gap-3 rounded-lg border bg-card p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              aria-label={t('settings.search')}
              placeholder={t('settings.search')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-8"
            />
          </div>
          <nav className="grid gap-1" aria-label={t('settings.groups.title')}>
            {[
              ['workspace', 'settings.groups.workspace'],
              ['queue', 'settings.queue'],
              ['routing', 'settings.routing'],
              ['engines', 'settings.groups.engines'],
              ['notifications', 'settings.groups.notifications'],
              ['setup', 'settings.groups.setup'],
              ['danger', 'settings.groups.danger'],
            ].map(([id, label]) => (
              <Button
                key={id}
                variant="ghost"
                size="sm"
                className={cn('w-full justify-start', section === id && 'bg-accent font-medium text-accent-foreground')}
                aria-pressed={section === id}
                onClick={() => {
                  setSection(id);
                  setSearch('');
                }}
              >
                {t(label)}
              </Button>
            ))}
          </nav>
        </aside>
        <div className="grid max-w-3xl min-w-0 items-start gap-4">
          <SettingsCard
            className={
              !matches(
                'workspace',
                'workspace.workspace',
                'workspace.name',
                'workspace.repositoryPath',
                'workspace.worktreeDirectory',
              )
                ? 'hidden'
                : undefined
            }
            icon={<FolderGit2 />}
            title={t('workspace.workspace')}
            description={t('settings.workspaceHint')}
          >
            <Field label={t('workspace.name')} isRequired layout="row" description={t('settings.help.workspaceName')}>
              <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <FolderField
              label={t('workspace.repositoryPath')}
              description={t('settings.help.repositoryPath')}
              layout="row"
              value={form.repoPath}
              onChange={(repoPath) => setForm((current) => ({ ...current, repoPath }))}
            />
            <FolderField
              label={t('workspace.worktreeDirectory')}
              description={t('settings.help.worktreesDir')}
              layout="row"
              value={form.worktreesDir}
              onChange={(worktreesDir) => setForm((current) => ({ ...current, worktreesDir }))}
              placeholder={t('workspace.worktreePlaceholder')}
            />
            {movesFolders && (
              <p className="flex gap-2 rounded-md bg-warning/10 p-3 text-xs/5 text-warning">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                {t('settings.folderChangeWarning')}
              </p>
            )}
            <Button
              className="w-fit"
              onClick={() =>
                h.attempt(
                  () =>
                    api.updateWorkspace(ws.id, {
                      name: form.name,
                      repoPath: form.repoPath,
                      worktreesDir: form.worktreesDir,
                    }),
                  t('settings.workspaceSaved'),
                )
              }
            >
              <Save />
              {t('workspace.saveWorkspace')}
            </Button>
          </SettingsCard>
          <SettingsCard
            className={
              !matches(
                'queue',
                'settings.queue',
                'settings.concurrentAgents',
                'settings.runsPerHour',
                'settings.timeoutMinutes',
                'settings.maxHops',
                'settings.leadBatchSec',
                'settings.quotaPausePercent',
              )
                ? 'hidden'
                : undefined
            }
            icon={<Gauge />}
            title={t('settings.queue')}
            description={t('settings.queueHint')}
          >
            <div className="grid gap-0">
              <Field
                label={t('settings.concurrentAgents')}
                layout="row"
                description={t('settings.help.concurrentAgents')}
              >
                <Input
                  type="number"
                  min="1"
                  value={form.maxConcurrent}
                  onChange={(e) => setForm({ ...form, maxConcurrent: Number(e.target.value) })}
                />
              </Field>
              <Field label={t('settings.runsPerHour')} layout="row" description={t('settings.help.runsPerHour')}>
                <Input
                  type="number"
                  min="1"
                  value={form.maxTurnsPerHour}
                  onChange={(e) => setForm({ ...form, maxTurnsPerHour: Number(e.target.value) })}
                />
              </Field>
              <Field label={t('settings.timeoutMinutes')} layout="row" description={t('settings.help.timeoutMinutes')}>
                <Input
                  type="number"
                  min="1"
                  value={form.turnTimeoutMin}
                  onChange={(e) => setForm({ ...form, turnTimeoutMin: Number(e.target.value) })}
                />
              </Field>
              <Field label={t('settings.maxHops')} layout="row" description={t('settings.help.maxHops')}>
                <Input
                  type="number"
                  min="1"
                  value={form.maxHops}
                  onChange={(e) => setForm({ ...form, maxHops: Number(e.target.value) })}
                />
              </Field>
              <Field label={t('settings.leadBatchSec')} layout="row" description={t('settings.help.leadBatchSec')}>
                <Input
                  type="number"
                  min="0"
                  max="3600"
                  value={form.leadBatchSec}
                  onChange={(e) => setForm({ ...form, leadBatchSec: Number(e.target.value) })}
                />
              </Field>
              <Field label={t('settings.quotaPausePercent')} layout="row" description={t('settings.quotaPauseHint')}>
                <Input
                  type="number"
                  min="1"
                  max="100"
                  value={form.quotaPausePercent}
                  onChange={(e) => setForm({ ...form, quotaPausePercent: Number(e.target.value) })}
                />
              </Field>
            </div>
            <Button
              className="w-fit"
              onClick={() =>
                h.attempt(
                  () =>
                    api.updateWorkspace(ws.id, {
                      settings: {
                        maxConcurrent: form.maxConcurrent,
                        maxTurnsPerHour: form.maxTurnsPerHour,
                        turnTimeoutMin: form.turnTimeoutMin,
                        maxHops: form.maxHops,
                        leadBatchSec: form.leadBatchSec,
                        quotaPausePercent: form.quotaPausePercent,
                      },
                    }),
                  t('settings.queueSaved'),
                )
              }
            >
              <Save />
              {t('settings.saveLimits')}
            </Button>
          </SettingsCard>
          <SettingsCard
            className={
              !matches('routing', 'settings.routing', 'settings.communicationMode', 'inbox.allowDirectMessages')
                ? 'hidden'
                : undefined
            }
            icon={<Route />}
            title={t('settings.routing')}
            description={t('settings.routingHint')}
          >
            <Field
              label={t('settings.communicationMode')}
              layout="row"
              description={t('settings.help.communicationMode')}
            >
              <Select
                value={form.routing}
                onValueChange={(v) => setForm({ ...form, routing: v === ROUTING.mesh ? ROUTING.mesh : ROUTING.star })}
              >
                <SelectTrigger className="w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="star">{t('agents.starThroughTheOrchestrator')}</SelectItem>
                  <SelectItem value="mesh">{t('agents.meshAgentsCanTalkDirectly')}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {form.routing === ROUTING.mesh && (
              <div>
                <div className="grid gap-0 border-t">
                  <p className="py-3 text-sm text-muted-foreground">{t('settings.help.directMessages')}</p>
                  {h.agents.flatMap((a, i) =>
                    h.agents.slice(i + 1).map((b) => {
                      const pair = [a.name, b.name] as [string, string];
                      // Pairs are unordered: a pair saved as [b, a] is the same link.
                      const isPair = (p: [string, string]) => p.includes(a.name) && p.includes(b.name);
                      const checked = form.directPairs.some(isPair);
                      return (
                        <SwitchField
                          key={pair.join(':')}
                          size="sm"
                          className="w-full justify-between border-b py-3 last:border-0"
                          description={t('settings.help.directMessages')}
                          layout="row"
                          checked={checked}
                          onChange={() => {
                            const next = checked
                              ? form.directPairs.filter((savedPair) => !isPair(savedPair))
                              : [...form.directPairs, pair];
                            setForm((current) => ({ ...current, directPairs: next }));
                          }}
                          label={
                            <>
                              {a.name} <ArrowLeftRight className="size-3.5" aria-hidden="true" /> {b.name}
                            </>
                          }
                        />
                      );
                    }),
                  )}
                </div>
              </div>
            )}
            <Button
              className="w-fit"
              onClick={() =>
                h.attempt(
                  () =>
                    api.updateWorkspace(ws.id, {
                      settings: {
                        routing: form.routing,
                        directPairs: form.directPairs,
                      },
                    }),
                  t('settings.routingSaved'),
                )
              }
            >
              <Save />
              {t('settings.saveRouting')}
            </Button>
          </SettingsCard>
          <SettingsCard
            className={
              !matches(
                'notifications',
                'notifications.settingsTitle',
                'notifications.enabled',
                ...NOTIFICATION_KINDS.map((kind) => `notifications.kind.${kind}`),
              )
                ? 'hidden'
                : undefined
            }
            icon={<BellRing />}
            title={t('notifications.settingsTitle')}
            description={t('notifications.settingsDescription')}
          >
            {!supportsNotifications ? (
              <p className="text-sm text-muted-foreground">{t('notifications.unsupported')}</p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  {t('notifications.permissionStatus', {
                    status: t(`notifications.permission.${notificationPermission}`),
                  })}
                </p>
                {notificationPermission === 'denied' && (
                  <p className="text-sm text-muted-foreground">{t('notifications.permissionBlocked')}</p>
                )}
                {notificationPermission === 'default' && (
                  <Button variant="outline" className="w-fit" onClick={() => void requestNotificationPermission()}>
                    {t('notifications.enable')}
                  </Button>
                )}
                <SwitchField
                  label={t('notifications.enabled')}
                  description={t('settings.help.notificationsEnabled')}
                  className="w-full justify-between border-b py-4"
                  layout="row"
                  checked={notificationDraft.enabled}
                  onChange={(enabled) => setNotificationDraft((current) => ({ ...current, enabled }))}
                />
                <div className="grid gap-0">
                  {NOTIFICATION_KINDS.map((kind: NotificationKind) => (
                    <SwitchField
                      key={kind}
                      size="sm"
                      label={t(`notifications.kind.${kind}`)}
                      description={t('settings.help.notificationKinds')}
                      className="w-full justify-between border-b py-3 last:border-0"
                      layout="row"
                      checked={notificationDraft.kinds[kind]}
                      onChange={(checked) =>
                        setNotificationDraft((current) => ({
                          ...current,
                          kinds: { ...current.kinds, [kind]: checked },
                        }))
                      }
                    />
                  ))}
                </div>
                <p className="text-sm text-muted-foreground">{t('notifications.focusAssistHint')}</p>
                <Button
                  variant="outline"
                  className="w-fit"
                  disabled={notificationPermission !== 'granted'}
                  onClick={sendTestNotification}
                >
                  {t('notifications.sendTest')}
                </Button>
                <Button className="w-fit" onClick={saveNotificationDraft}>
                  <Save />
                  {t('settings.saveNotifications')}
                </Button>
              </>
            )}
          </SettingsCard>
          <SettingsCard
            className={!matches('engines', 'settings.engines') ? 'hidden' : undefined}
            icon={<Bot />}
            title={t('settings.engines')}
            description={t('settings.enginesHint')}
          >
            <Button variant="outline" className="w-fit" onClick={() => navigate(PAGE.engines)}>
              {t('settings.openEngines')}
            </Button>
          </SettingsCard>
          <SettingsCard
            className={!matches('setup', 'guide.setup.title') ? 'hidden' : undefined}
            icon={<Bot />}
            title={t('guide.settingsTitle')}
            description={t('guide.settingsHint')}
          >
            <Button variant="outline" className="w-fit" onClick={onStartSetup}>
              {t('guide.setup.open')}
            </Button>
          </SettingsCard>
          <SettingsCard
            className={cn(
              'ring-destructive/40 [&_h2]:text-destructive',
              !matches('danger', 'settings.dangerZone') ? 'hidden' : undefined,
            )}
            icon={<TriangleAlert />}
            title={t('settings.dangerZone')}
            description={t('workspace.deleteConfirmation')}
          >
            <ConfirmButton
              className="w-fit"
              title={t('workspace.deleteWorkspaceTitle', { name: ws.name })}
              description={t('workspace.deleteConfirmation')}
              onConfirm={async () => {
                if (await h.attempt(() => api.deleteWorkspace(ws.id), t('settings.workspaceDeleted')))
                  location.hash = `/${PAGE.inbox}`;
              }}
            >
              <Trash2 />
              {t('workspace.deleteWorkspace')}
            </ConfirmButton>
          </SettingsCard>
        </div>
      </div>
    </div>
  );
}

function SettingsCard({
  icon,
  title,
  description,
  className,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn('grid gap-4 p-5', className)}>
      <header className="flex gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4.5">
          {icon}
        </span>
        <div>
          <SectionTitle>{title}</SectionTitle>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </header>
      {children}
    </Card>
  );
}
