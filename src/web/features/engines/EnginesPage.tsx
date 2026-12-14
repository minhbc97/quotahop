import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Cpu, Plus, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/shared';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { api, ENGINE, FALLBACK_ENGINES, hasArgs, toggleArgPreset, type Engine, type EngineDefaults } from '@/lib/api';
import { useHub } from '@/lib/hub';
import { qk } from '@/lib/query';
import { t } from '@/lib/i18n';

const SELECT_DEFAULT = '__default__';

export function EnginesPage() {
  useTranslation();
  const h = useHub();
  const queryClient = useQueryClient();
  const meta = h.meta;
  const settings = h.ws?.settings.engineDefaults;
  const [selected, setSelected] = useState<Engine>(settings?.engine ?? ENGINE.claude);
  const [isAddOpen, setAddOpen] = useState(false);
  const statuses = useQuery({ queryKey: qk.engineStatuses, queryFn: () => api.engineStatuses() });
  const usage = useQuery({ queryKey: qk.usage, queryFn: () => api.usage() });
  const engine = meta?.engines.find((item) => item.id === selected);
  const fallbackInfo = settings?.fallbackEngine
    ? meta?.engines.find((item) => item.id === settings.fallbackEngine)
    : undefined;
  const status = statuses.data?.find((item) => item.engine === selected);
  const currentUsage = usage.data?.engines.find((item) => item.engine === selected);

  const saveDefaults = async (patch: Partial<EngineDefaults>) => {
    if (!h.ws || !settings) return;
    const next = { ...settings, ...patch };
    if (next.engine === next.fallbackEngine) {
      next.fallbackEngine = null;
      next.fallbackModel = '';
      next.fallbackExtraArgs = '';
    }
    const saved = await h.attempt(() => api.updateWorkspace(h.ws!.id, { settings: { engineDefaults: next } }));
    if (saved) setSelected(next.engine);
  };
  const refreshStatus = async () => {
    const refreshed = await h.attempt(() => api.engineStatuses(true));
    if (refreshed) queryClient.setQueryData(qk.engineStatuses, refreshed);
    void queryClient.invalidateQueries({ queryKey: qk.usage });
  };
  const copyLogin = async () => {
    if (!engine?.loginCommand) return;
    try {
      await navigator.clipboard.writeText(engine.loginCommand);
      toast.success(t('engines.copied'));
    } catch {
      toast.error(t('engines.copyFailed'));
    }
  };

  if (!meta || !settings) return null;
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('engines.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t('engines.description')}</p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus />
          {t('engines.add')}
        </Button>
      </header>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <Card className="h-fit gap-1 p-2">
          {meta.engines
            .filter((item) => item.id !== ENGINE.custom && item.id !== ENGINE.openrouter)
            .map((item) => {
              const itemStatus = statuses.data?.find((entry) => entry.engine === item.id);
              return (
                <Button
                  key={item.id}
                  variant="ghost"
                  className={`h-auto w-full justify-start gap-3 px-3 py-2.5 ${selected === item.id ? 'bg-primary/10 text-primary-ink' : ''}`}
                  onClick={() => setSelected(item.id)}
                >
                  <Cpu className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-medium">{item.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {itemStatus?.version ??
                        (itemStatus?.installed === false
                          ? t('engines.notInstalledShort')
                          : itemStatus?.installed === true
                            ? t('engines.installed')
                            : t('engines.statusUnknown'))}
                    </span>
                  </span>
                  {settings.engine === item.id && <Check className="size-4 text-primary" />}
                </Button>
              );
            })}
        </Card>
        {engine && (
          <Card className="min-w-0 gap-0 p-0">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
              <div>
                <h2 className="text-lg font-semibold">{engine.label}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {status?.installed === true
                    ? t('engines.installed')
                    : status?.installed === false
                      ? t('engines.notInstalledShort')
                      : t('engines.statusUnknown')}
                  {status?.version ? ` · ${status.version}` : ''}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={refreshStatus}>
                <RefreshCw />
                {t('engines.checkAgain')}
              </Button>
            </div>
            <div className="grid gap-6 p-5">
              {engine.loginCommand && (
                <section className="grid gap-2">
                  <h3 className="font-medium">{t('engines.signIn')}</h3>
                  <p className="text-sm text-muted-foreground">{t('engines.signInHelp')}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="min-w-0 flex-1 rounded-md bg-muted px-3 py-2 font-mono text-sm break-all">
                      {engine.loginCommand}
                    </code>
                    <Button variant="outline" size="sm" onClick={() => void copyLogin()}>
                      <Copy />
                      {t('engines.copy')}
                    </Button>
                    <span className="text-xs text-muted-foreground">{t('engines.signInUnknown')}</span>
                  </div>
                </section>
              )}
              {engine.installUrl && status?.installed === false && (
                <a
                  className="text-sm text-primary underline underline-offset-4"
                  href={engine.installUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('engines.install')}
                </a>
              )}
              {currentUsage && currentUsage.windows.length > 0 && (
                <section className="grid gap-3">
                  <h3 className="font-medium">{t('engines.usage')}</h3>
                  {currentUsage.windows.map((window) => (
                    <div key={window.window} className="grid gap-1.5">
                      <div className="flex justify-between gap-3 text-sm">
                        <span>{t(`usage.window.${window.window}`)}</span>
                        <span className="text-muted-foreground">
                          {window.usedPercent}%
                          {window.resetsAt ? ` · ${new Date(window.resetsAt).toLocaleString()}` : ''}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={t(`usage.window.${window.window}`)}
                        aria-valuenow={window.usedPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2 overflow-hidden rounded-full bg-muted"
                      >
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.min(100, Math.max(0, window.usedPercent))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </section>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('engines.defaultEngine')}>
                  <Switch
                    checked={settings.engine === engine.id}
                    onCheckedChange={(checked) =>
                      checked &&
                      void saveDefaults({
                        engine: engine.id,
                        command: engine.defaultCommand,
                        extraArgs: engine.defaultExtraArgs,
                      })
                    }
                    aria-label={t('engines.useAsDefault')}
                  />
                </Field>
                <Field label={t('engines.defaultModel')}>
                  <Input
                    key={`${engine.id}-${settings.engine === engine.id ? settings.model : ''}`}
                    defaultValue={settings.engine === engine.id ? settings.model : ''}
                    placeholder={t('engines.cliDefaultModel')}
                    onBlur={(event) =>
                      void saveDefaults({
                        engine: engine.id,
                        command: engine.defaultCommand,
                        extraArgs: settings.engine === engine.id ? settings.extraArgs : engine.defaultExtraArgs,
                        model: event.target.value,
                      })
                    }
                  />
                </Field>
              </div>
              {settings.engine === engine.id && (
                <PresetSwitches
                  engine={engine}
                  value={settings.extraArgs}
                  onChange={(extraArgs) => void saveDefaults({ extraArgs })}
                />
              )}
              <Field label={t('engines.fallback')}>
                <Select
                  value={settings.fallbackEngine ?? SELECT_DEFAULT}
                  onValueChange={(value) =>
                    void saveDefaults({
                      fallbackEngine: value === SELECT_DEFAULT ? null : (value as Engine),
                      fallbackExtraArgs:
                        value === SELECT_DEFAULT
                          ? ''
                          : (meta.engines.find((item) => item.id === value)?.defaultExtraArgs ?? ''),
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={t('engines.noFallback')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SELECT_DEFAULT}>{t('engines.noFallback')}</SelectItem>
                    {FALLBACK_ENGINES.filter((id) => id !== settings.engine).map((id) => (
                      <SelectItem key={id} value={id}>
                        {meta.engines.find((item) => item.id === id)?.label ?? id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {settings.fallbackEngine && (
                <Field label={t('engines.fallbackModel')}>
                  <Input
                    key={`${settings.fallbackEngine}-${settings.fallbackModel}`}
                    defaultValue={settings.fallbackModel}
                    placeholder={t('engines.cliDefaultModel')}
                    onBlur={(event) => void saveDefaults({ fallbackModel: event.target.value })}
                  />
                </Field>
              )}
              {fallbackInfo && (
                <PresetSwitches
                  engine={fallbackInfo}
                  value={settings.fallbackExtraArgs}
                  onChange={(fallbackExtraArgs) => void saveDefaults({ fallbackExtraArgs })}
                />
              )}
              <Collapsible>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm">
                    {t('engines.advanced')}
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="grid gap-3 pt-3 sm:grid-cols-2">
                  <Field label={t('engines.command')}>
                    <Input
                      key={`${engine.id}-${settings.command}`}
                      defaultValue={settings.engine === engine.id ? settings.command : engine.defaultCommand}
                      onBlur={(event) => void saveDefaults({ command: event.target.value })}
                    />
                  </Field>
                  <Field label={t('engines.extraArgs')}>
                    <Input
                      key={`${engine.id}-${settings.extraArgs}`}
                      defaultValue={settings.engine === engine.id ? settings.extraArgs : engine.defaultExtraArgs}
                      onBlur={(event) => void saveDefaults({ extraArgs: event.target.value })}
                    />
                  </Field>
                </CollapsibleContent>
              </Collapsible>
            </div>
          </Card>
        )}
      </div>
      <AddEngineDialog
        open={isAddOpen}
        onOpenChange={setAddOpen}
        engines={meta.engines.filter((item) => item.id !== ENGINE.custom && item.id !== ENGINE.openrouter)}
        current={settings}
        onSave={saveDefaults}
      />
    </div>
  );
}

function PresetSwitches({
  engine,
  value,
  onChange,
}: {
  engine: NonNullable<ReturnType<typeof useHub>['meta']>['engines'][number];
  value: string;
  onChange: (value: string) => void;
}) {
  if (!engine.argPresets.length) return null;
  return (
    <section className="grid gap-2">
      <h3 className="font-medium">{t('engines.commonOptions')}</h3>
      {engine.argPresets.map((preset) => (
        <div key={preset.id} className="flex items-center justify-between gap-4 border-b py-2 last:border-0">
          <p className="text-sm">{t(`agents.argPreset.${preset.id}`)}</p>
          <Switch
            checked={hasArgs(value, preset.args)}
            onCheckedChange={(checked) => onChange(toggleArgPreset(value, preset, engine.argPresets, checked))}
            aria-label={t(`agents.argPreset.${preset.id}`)}
          />
        </div>
      ))}
    </section>
  );
}

function AddEngineDialog({
  open,
  onOpenChange,
  engines,
  current,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  engines: NonNullable<ReturnType<typeof useHub>['meta']>['engines'];
  current: EngineDefaults;
  onSave: (patch: Partial<EngineDefaults>) => Promise<void>;
}) {
  const [step, setStep] = useState(0);
  const [engineId, setEngineId] = useState<Engine>(current.engine);
  const [manualSetup, setManualSetup] = useState(false);
  const [command, setCommand] = useState(current.command);
  const [extraArgs, setExtraArgs] = useState(current.extraArgs);
  const engine = engines.find((item) => item.id === engineId);
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setManualSetup(false);
    setEngineId(current.engine);
    setCommand(current.command);
    setExtraArgs(current.extraArgs);
  }, [open, current]);
  const finish = async () => {
    if (!engine) return;
    await onSave({
      engine: engine.id,
      command: manualSetup ? command : engine.defaultCommand,
      extraArgs: manualSetup ? extraArgs : engine.defaultExtraArgs,
      model: '',
    });
    onOpenChange(false);
    setStep(0);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('engines.addTitle')}</DialogTitle>
          <DialogDescription>{t(`engines.steps.${step}`)}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2" aria-label={t('engines.stepsLabel')}>
          {[0, 1, 2].map((index) => (
            <div key={index} className={`h-1 flex-1 rounded-full ${index <= step ? 'bg-primary' : 'bg-muted'}`} />
          ))}
        </div>
        {step === 0 && (
          <Field label={t('engines.chooseEngine')}>
            <Select
              value={engineId}
              onValueChange={(value) => {
                setEngineId(value as Engine);
                const picked = engines.find((item) => item.id === value);
                if (picked) {
                  setCommand(picked.defaultCommand);
                  setExtraArgs(picked.defaultExtraArgs);
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {engines.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        {step === 1 && engine && (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">{t('engines.signInHelp')}</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 rounded-md bg-muted px-3 py-2 font-mono break-all">
                {engine.loginCommand ?? t('engines.noSignInCommand')}
              </code>
              {engine.loginCommand && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(engine.loginCommand ?? '')
                      .then(() => toast.success(t('engines.copied')))
                  }
                >
                  <Copy />
                  {t('engines.copy')}
                </Button>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{t('engines.signInUnknown')}</p>
          </div>
        )}
        {step === 2 && engine && (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">{t('engines.defaultsHelp')}</p>
            <p className="font-medium">
              {t('engines.defaultEngine')}: {engine.label}
            </p>
            <p className="text-sm text-muted-foreground">
              {t('engines.fallback')}: {t('engines.configuredOnSave')}
            </p>
            {manualSetup && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t('engines.command')}>
                  <Input value={command} onChange={(event) => setCommand(event.target.value)} />
                </Field>
                <Field label={t('engines.extraArgs')}>
                  <Input value={extraArgs} onChange={(event) => setExtraArgs(event.target.value)} />
                </Field>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          {step > 0 && (
            <Button variant="outline" onClick={() => setStep(step - 1)}>
              {t('common.back')}
            </Button>
          )}
          {step < 2 ? (
            <Button onClick={() => setStep(step + 1)}>{t('common.continue')}</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => setManualSetup((value) => !value)}>
                {t(manualSetup ? 'engines.useRecommended' : 'engines.manualSetup')}
              </Button>
              <Button onClick={() => void finish()}>{t('engines.setDefault')}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
