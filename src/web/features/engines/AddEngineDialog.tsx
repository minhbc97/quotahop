import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Field } from '@/components/shared';
import { ProviderIcon } from '@/components/ProviderIcon';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, ENGINE_HOME_ENV, FALLBACK_ENGINES, type EngineInfo, type EngineProfileInfo } from '@/lib/api';
import { useHub } from '@/lib/hub';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const STEPS = ['engine', 'identity', 'config'] as const;

/** Every CLI already has a built-in profile, so a new one is named after the next free number. */
function freeLabel(label: string, taken: EngineProfileInfo[]): string {
  let n = 2;
  while (taken.some((p) => p.label.toLowerCase() === `${label} ${n}`.toLowerCase())) n++;
  return `${label} ${n}`;
}

export function AddEngineDialog({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: (profile: EngineProfileInfo) => void;
}) {
  useTranslation();
  const h = useHub();
  const [step, setStep] = useState(0);
  const [engine, setEngine] = useState<EngineInfo | null>(null);
  const [form, setForm] = useState({ label: '', command: '', extraArgs: '' });
  const [isSaving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setEngine(null);
  }, [open]);

  const choose = (info: EngineInfo) => {
    setEngine(info);
    setForm({
      label: freeLabel(info.label, h.meta?.engineProfiles ?? []),
      command: info.defaultCommand,
      extraArgs: info.defaultExtraArgs,
    });
  };
  const isLast = step === STEPS.length - 1;
  const canContinue = [!!engine, !!form.label.trim(), !!form.command.trim()][step];
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!engine || !canContinue) return;
    if (!isLast) return setStep(step + 1);
    setSaving(true);
    const added = await h.attempt(() => api.addEngineProfile({ engine: engine.id, ...form }), t('engines.added'));
    setSaving(false);
    if (!added) return;
    onOpenChange(false);
    onAdded(added);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={(event) => void submit(event)} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>{t('engines.addTitle')}</DialogTitle>
            <DialogDescription>{t('engines.addDescription')}</DialogDescription>
          </DialogHeader>
          <ol className="grid grid-cols-3 gap-1 rounded-lg border bg-subtle p-1" aria-label={t('engines.stepsLabel')}>
            {STEPS.map((name, i) => (
              <li
                key={name}
                aria-current={i === step ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-md px-2 py-1.5 font-medium',
                  i === step ? 'bg-accent' : 'text-muted-foreground',
                )}
              >
                <span
                  className={cn(
                    'grid size-5 place-items-center rounded-full text-xs',
                    i < step ? 'bg-primary text-primary-foreground' : 'bg-muted',
                    i === step && 'text-primary-ink',
                  )}
                >
                  {i < step ? <Check className="size-3" /> : i + 1}
                </span>
                {t(`engines.step.${name}`)}
              </li>
            ))}
          </ol>
          {step === 0 && (
            <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label={t('engines.step.engine')}>
              {h.meta?.engines
                .filter((info) => FALLBACK_ENGINES.includes(info.id))
                .map((info) => {
                  const isChosen = engine?.id === info.id;
                  // Already in the list, and this CLI has no way to hold a second account.
                  const isTaken = !ENGINE_HOME_ENV[info.id];
                  return (
                    <Button
                      key={info.id}
                      type="button"
                      variant="outline"
                      aria-pressed={isChosen}
                      disabled={isTaken}
                      className={cn('h-12 justify-start gap-3 px-3', isChosen && 'border-primary-ink bg-primary/10')}
                      onClick={() => choose(info)}
                    >
                      <ProviderIcon engine={info.id} className="size-5" />
                      {info.label}
                      {isTaken && <span className="ml-auto text-xs font-normal">{t('engines.alreadyAdded')}</span>}
                      {!isTaken && info.installed === false && (
                        <span className="text-xs font-normal text-muted-foreground">
                          {t('engines.notInstalledShort')}
                        </span>
                      )}
                      {isChosen && <Check className="ml-auto text-primary-ink" />}
                    </Button>
                  );
                })}
            </div>
          )}
          {step === 1 && engine && (
            <div>
              <Field
                label={t('engines.displayName')}
                description={t('engines.displayNameHelp')}
                layout="row"
                isRequired
              >
                <Input
                  required
                  autoFocus
                  maxLength={60}
                  value={form.label}
                  onChange={(event) => setForm({ ...form, label: event.target.value })}
                />
              </Field>
              <p className="text-sm text-muted-foreground">{t('engines.ownSignIn', { name: engine.label })}</p>
            </div>
          )}
          {step === 2 && (
            <div>
              <Field label={t('engines.command')} description={t('engines.commandHelp')} layout="row" isRequired>
                <Input
                  required
                  autoFocus
                  value={form.command}
                  onChange={(event) => setForm({ ...form, command: event.target.value })}
                />
              </Field>
              <Field label={t('engines.extraArgs')} description={t('engines.extraArgsHelp')} layout="row">
                <Input
                  value={form.extraArgs}
                  onChange={(event) => setForm({ ...form, extraArgs: event.target.value })}
                />
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => (step === 0 ? onOpenChange(false) : setStep(step - 1))}
            >
              {t(step === 0 ? 'common.cancel' : 'engines.back')}
            </Button>
            <Button type="submit" disabled={!canContinue || isSaving}>
              {t(isLast ? 'engines.add' : 'engines.next')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
