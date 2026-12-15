import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Plus, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ModelPicker } from '@/components/ModelPicker';
import { ProviderIcon } from '@/components/ProviderIcon';
import { Field, PageHeading, SectionTitle } from '@/components/shared';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  api,
  profileKey,
  type EngineDefaults,
  type EngineProfile,
  type EngineProfileInfo,
  type EngineStatus,
  type EngineUsage,
  type Meta,
  type Workspace,
} from '@/lib/api';
import { engineAs, isSignedIn, pickableProfiles, storedProfile } from '@/lib/engines';
import { useHub } from '@/lib/hub';
import { i18n, t } from '@/lib/i18n';
import { qk } from '@/lib/query';
import { cn } from '@/lib/utils';
import { AddEngineDialog } from './AddEngineDialog';
import { EngineDetail } from './EngineDetail';
import { PresetRows, TextRow } from './rows';

const NO_FALLBACK = '__none__';

export function EnginesPage() {
  useTranslation();
  const h = useHub();
  const queryClient = useQueryClient();
  const { meta, ws } = h;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isAdding, setAdding] = useState(false);
  const statuses = useQuery({ queryKey: qk.engineStatuses, queryFn: () => api.engineStatuses() });
  const usage = useQuery({ queryKey: qk.usage, queryFn: () => api.usage() });
  const refresh = useMutation({
    mutationFn: () => api.engineStatuses(true),
    onSuccess: (refreshed) => {
      queryClient.setQueryData(qk.engineStatuses, refreshed);
      void queryClient.invalidateQueries({ queryKey: qk.usage });
      void queryClient.invalidateQueries({ queryKey: qk.engineModels });
    },
    onError: (error) => toast.error(error.message),
  });

  if (!meta || !ws) return null;
  const { engineDefaults } = ws.settings;
  const mainId = profileKey(engineDefaults.engine, engineDefaults.engineProfile);
  const profiles = meta.engineProfiles;
  const selected = profiles.find((p) => p.id === (selectedId ?? mainId)) ?? profiles[0];
  const statusOf = (id: string) => statuses.data?.find((s) => s.profile === id);
  const usageOf = (id: string) => usage.data?.engines.find((u) => u.profile === id);
  const isChecking = statuses.isFetching || refresh.isPending;
  const reread = () => {
    void queryClient.invalidateQueries({ queryKey: qk.engineStatuses });
    void queryClient.invalidateQueries({ queryKey: qk.usage });
  };
  // Written straight to the cache: re-reading meta takes long enough for the next quick toggle to undo this one.
  const setProfiles = (change: (profiles: EngineProfileInfo[]) => EngineProfileInfo[]) =>
    queryClient.setQueryData<Meta>(qk.meta, (m) => m && { ...m, engineProfiles: change(m.engineProfiles) });
  const save = async (id: string, patch: Partial<EngineProfile>) => {
    const saved = await h.attempt(async () => {
      const updated = await api.updateEngineProfile(id, patch);
      setProfiles((all) => all.map((p) => (p.id === id ? updated : p)));
      return updated;
    });
    if (saved && ('command' in patch || 'isEnabled' in patch)) reread();
  };
  const remove = async (id: string) => {
    if (!(await h.attempt(() => api.deleteEngineProfile(id), t('engines.deleted')))) return;
    setSelectedId(null);
    setProfiles((all) => all.filter((p) => p.id !== id));
    reread();
  };

  return (
    <div className="w-full">
      <PageHeading
        title={t('engines.title')}
        subtitle={t('engines.description')}
        action={
          <>
            <span className="text-xs text-muted-foreground">
              {isChecking
                ? t('engines.checking')
                : statuses.dataUpdatedAt > 0 &&
                  t('engines.checkedAt', {
                    time: new Date(statuses.dataUpdatedAt).toLocaleTimeString(i18n.resolvedLanguage || 'en', {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                  })}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('engines.checkAgain')}
              title={t('engines.checkAgain')}
              disabled={isChecking}
              onClick={() => refresh.mutate()}
            >
              <RefreshCw className={cn(isChecking && 'animate-spin')} />
            </Button>
            <Button onClick={() => setAdding(true)}>
              <Plus />
              {t('engines.add')}
            </Button>
          </>
        }
      />
      <div className="grid gap-8">
        <Card className="grid grid-cols-[20rem_minmax(0,1fr)] gap-0 py-0">
          <div className="border-r bg-subtle">
            <ul className="divide-y border-b">
              {profiles.map((p) => (
                <ProfileItem
                  key={p.id}
                  profile={p}
                  status={statusOf(p.id)}
                  usage={usageOf(p.id)}
                  isChecking={statuses.isLoading}
                  isSelected={p.id === selected?.id}
                  isMain={p.id === mainId}
                  onSelect={() => setSelectedId(p.id)}
                  onToggle={(isEnabled) => void save(p.id, { isEnabled })}
                />
              ))}
            </ul>
            <Button
              variant="ghost"
              className="h-12 w-full justify-start gap-3 rounded-none px-4 font-normal text-muted-foreground"
              onClick={() => setAdding(true)}
            >
              <Plus className="size-5" />
              {t('engines.add')}
            </Button>
          </div>
          {selected && (
            <EngineDetail
              key={selected.id}
              profile={selected}
              info={meta.engines.find((e) => e.id === selected.engine)}
              status={statusOf(selected.id)}
              usage={usageOf(selected.id)}
              onSave={(patch) => void save(selected.id, patch)}
              onDelete={() => void remove(selected.id)}
            />
          )}
        </Card>
        <NewAgentDefaults meta={meta} ws={ws} />
      </div>
      <AddEngineDialog
        open={isAdding}
        onOpenChange={setAdding}
        onAdded={(profile) => {
          setProfiles((all) => [...all, profile]);
          setSelectedId(profile.id);
          reread();
        }}
      />
    </div>
  );
}

function ProfileItem({
  profile,
  status,
  usage,
  isChecking,
  isSelected,
  isMain,
  onSelect,
  onToggle,
}: {
  profile: EngineProfileInfo;
  status: EngineStatus | undefined;
  usage: EngineUsage | undefined;
  isChecking: boolean;
  isSelected: boolean;
  isMain: boolean;
  onSelect: () => void;
  onToggle: (isEnabled: boolean) => void;
}) {
  const signedIn = isSignedIn(status, usage);
  const isBroken = status?.installed === false || signedIn === false;
  const plan = status?.plan ?? usage?.plan;
  const state = !profile.isEnabled
    ? t('engines.disabled')
    : isChecking
      ? t('engines.checking')
      : status?.installed === false
        ? t('engines.notInstalledShort')
        : signedIn === false
          ? t('engines.signedOut')
          : signedIn
            ? t('engines.signedIn')
            : status?.installed
              ? t('engines.installed')
              : t('engines.statusUnknown');
  return (
    <li
      className={cn('flex items-center gap-2 pr-4 transition-colors', isSelected ? 'bg-accent' : 'hover:bg-muted/50')}
    >
      <Button
        variant="ghost"
        aria-pressed={isSelected}
        className="h-auto min-h-18 min-w-0 flex-1 items-start justify-start gap-3 rounded-none px-4 py-3 text-left hover:bg-transparent dark:hover:bg-transparent"
        onClick={onSelect}
      >
        <ProviderIcon engine={profile.engine} className="mt-0.5 size-5" />
        <span className={cn('min-w-0 flex-1', !profile.isEnabled && 'opacity-60')}>
          <span className="flex items-baseline gap-2">
            <span className="max-w-3/4 shrink-0 truncate font-medium">{profile.label}</span>
            <code className="truncate text-xs font-normal text-muted-foreground">
              {status?.version?.split(' (')[0]}
            </code>
          </span>
          <span className="mt-1 flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
            <span
              aria-hidden
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                !profile.isEnabled || !status ? 'bg-muted-foreground' : isBroken ? 'bg-destructive' : 'bg-success',
              )}
            />
            <span className="truncate">
              {state}
              {signedIn && plan && <span className="capitalize"> · {plan}</span>}
              {isMain && ` · ${t('engines.defaultBadge')}`}
            </span>
          </span>
        </span>
      </Button>
      <Switch
        checked={profile.isEnabled}
        aria-label={t('engines.enable', { name: profile.label })}
        onCheckedChange={onToggle}
      />
    </li>
  );
}

function NewAgentDefaults({ meta, ws }: { meta: Meta; ws: Workspace }) {
  const h = useHub();
  const { engineDefaults } = ws.settings;
  const mainId = profileKey(engineDefaults.engine, engineDefaults.engineProfile);
  const fallbackId =
    engineDefaults.fallbackEngine && profileKey(engineDefaults.fallbackEngine, engineDefaults.fallbackProfile);
  const mainInfo = meta.engines.find((e) => e.id === engineDefaults.engine);
  const fallbackInfo = meta.engines.find((e) => e.id === engineDefaults.fallbackEngine);
  const noFallback = { fallbackEngine: null, fallbackProfile: '', fallbackModel: '', fallbackExtraArgs: '' };
  const saveDefaults = (patch: Partial<EngineDefaults>) =>
    void h.attempt(() => api.updateWorkspace(ws.id, { settings: { engineDefaults: { ...engineDefaults, ...patch } } }));
  const pickMain = (id: string) => {
    const p = meta.engineProfiles.find((item) => item.id === id);
    if (!p) return;
    saveDefaults({
      engine: p.engine,
      engineProfile: storedProfile(p),
      model: '',
      command: p.command,
      extraArgs: p.extraArgs,
      // The same account cannot stand in for itself.
      ...(id === fallbackId ? noFallback : {}),
    });
  };
  const pickFallback = (id: string) => {
    const p = meta.engineProfiles.find((item) => item.id === id);
    saveDefaults(
      p
        ? {
            fallbackEngine: p.engine,
            fallbackProfile: storedProfile(p),
            fallbackModel: '',
            fallbackExtraArgs: p.extraArgs,
          }
        : noFallback,
    );
  };
  return (
    <section className="grid gap-2.5">
      <div>
        <SectionTitle>{t('engines.defaultEngine')}</SectionTitle>
        <p className="text-sm text-muted-foreground">{t('engines.defaultsHelp')}</p>
      </div>
      <Card className="gap-0 px-5 py-0">
        <Field label={t('engines.mainEngine')} layout="row">
          <ProfileSelect value={mainId} profiles={pickableProfiles(meta, mainId)} onChange={pickMain} />
        </Field>
        <Field label={t('engines.defaultModel')} layout="row">
          <ModelPicker
            engine={engineAs(meta, engineDefaults.engine, engineDefaults.engineProfile)}
            value={engineDefaults.model}
            onChange={(model) => saveDefaults({ model })}
          />
        </Field>
        {mainInfo && (
          <PresetRows
            engine={mainInfo}
            value={engineDefaults.extraArgs}
            onChange={(extraArgs) => saveDefaults({ extraArgs })}
          />
        )}
        <Field label={t('engines.fallback')} layout="row">
          <ProfileSelect
            value={fallbackId ?? NO_FALLBACK}
            profiles={pickableProfiles(meta, fallbackId).filter((p) => p.id !== mainId)}
            emptyLabel={t('engines.noFallback')}
            onChange={pickFallback}
          />
        </Field>
        {fallbackInfo && (
          <>
            <Field label={t('engines.fallbackModel')} layout="row">
              <ModelPicker
                engine={engineAs(meta, engineDefaults.fallbackEngine, engineDefaults.fallbackProfile)}
                value={engineDefaults.fallbackModel}
                onChange={(fallbackModel) => saveDefaults({ fallbackModel })}
              />
            </Field>
            <PresetRows
              engine={fallbackInfo}
              value={engineDefaults.fallbackExtraArgs}
              onChange={(fallbackExtraArgs) => saveDefaults({ fallbackExtraArgs })}
            />
          </>
        )}
        <Collapsible>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="group my-3 -ml-2">
              {t('engines.advanced')}
              <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="border-t">
            <TextRow
              label={t('engines.command')}
              value={engineDefaults.command}
              onSave={(command) => saveDefaults({ command })}
            />
            <TextRow
              label={t('engines.extraArgs')}
              value={engineDefaults.extraArgs}
              onSave={(extraArgs) => saveDefaults({ extraArgs })}
            />
          </CollapsibleContent>
        </Collapsible>
      </Card>
    </section>
  );
}

function ProfileSelect({
  value,
  profiles,
  emptyLabel,
  onChange,
}: {
  value: string;
  profiles: EngineProfileInfo[];
  emptyLabel?: string;
  onChange: (id: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {emptyLabel && <SelectItem value={NO_FALLBACK}>{emptyLabel}</SelectItem>}
        {profiles.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            <ProviderIcon engine={p.engine} />
            {p.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
