import { useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { ConfirmButton, Field, SectionTitle } from '@/components/shared';
import { ProviderIcon } from '@/components/ProviderIcon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { WindowRow } from '@/features/usage/UsageMeters';
import {
  ENGINE,
  USAGE_STATUS,
  type EngineInfo,
  type EngineProfile,
  type EngineProfileInfo,
  type EngineStatus,
  type EngineUsage,
} from '@/lib/api';
import { allModels } from '@/lib/engines';
import { t } from '@/lib/i18n';
import { groupModels } from '@/lib/models';
import { AccountSection } from './AccountSection';
import { PresetRows, TextRow } from './rows';

const CURSOR_API_KEYS_URL = 'https://grok.com/dashboard/api-keys';

/** Everything about one engine profile: its sign-in, limits, command and models. */
export function EngineDetail({
  profile,
  info,
  status,
  usage,
  onSave,
  onDelete,
}: {
  profile: EngineProfileInfo;
  info: EngineInfo | undefined;
  status: EngineStatus | undefined;
  usage: EngineUsage | undefined;
  onSave: (patch: Partial<EngineProfile>) => void;
  onDelete: () => void;
}) {
  return (
    <div className="grid min-w-0 content-start gap-8 p-5">
      <section>
        <header className="flex min-h-8 items-center gap-3">
          <ProviderIcon engine={profile.engine} className="size-5" />
          <h2 className="truncate text-lg font-semibold">{profile.label}</h2>
          <code className="ml-auto truncate text-xs text-muted-foreground">{status?.version}</code>
          {!profile.isBuiltIn && (
            <ConfirmButton
              title={t('engines.deleteTitle', { name: profile.label })}
              description={t('engines.deleteHelp')}
              onConfirm={onDelete}
            >
              <Trash2 />
              {t('common.delete')}
            </ConfirmButton>
          )}
        </header>
        <TextRow
          label={t('engines.displayName')}
          description={t('engines.displayNameHelp')}
          value={profile.label}
          onSave={(label) => onSave({ label })}
        />
      </section>

      <AccountSection profile={profile} info={info} status={status} usage={usage} />

      {usage && usage.windows.length > 0 && (
        <section className="grid gap-3">
          <SectionTitle>{t('engines.usage')}</SectionTitle>
          {usage.windows.map((window) => (
            <WindowRow key={window.window} window={window} />
          ))}
        </section>
      )}

      {profile.engine === ENGINE.cursor && usage?.status === USAGE_STATUS.noSource && (
        <section className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <SectionTitle>{t('engines.usage')}</SectionTitle>
            <p className="text-sm text-muted-foreground">{t('engines.cursorUsageHelp')}</p>
          </div>
          <Button variant="outline" asChild>
            <a href={CURSOR_API_KEYS_URL} target="_blank" rel="noreferrer">
              <ExternalLink />
              {t('engines.createApiKey')}
            </a>
          </Button>
        </section>
      )}

      <section>
        <SectionTitle>{t('engines.runtime')}</SectionTitle>
        <p className="text-sm text-muted-foreground">{t('engines.runtimeHelp')}</p>
        <TextRow
          label={t('engines.command')}
          description={t('engines.commandHelp')}
          value={profile.command}
          onSave={(command) => onSave({ command })}
        />
        {info && <PresetRows engine={info} value={profile.extraArgs} onChange={(extraArgs) => onSave({ extraArgs })} />}
        <TextRow
          label={t('engines.extraArgs')}
          description={t('engines.extraArgsHelp')}
          value={profile.extraArgs}
          onSave={(extraArgs) => onSave({ extraArgs })}
        />
      </section>

      <ModelsSection profile={profile} info={info} onSave={onSave} />
    </div>
  );
}

function ModelsSection({
  profile,
  info,
  onSave,
}: {
  profile: EngineProfileInfo;
  info: EngineInfo | undefined;
  onSave: (patch: Partial<EngineProfile>) => void;
}) {
  const [newId, setNewId] = useState('');
  const models = allModels(info, profile);
  const families = groupModels(models);
  const isHidden = (id: string) => profile.hiddenModels.includes(id);
  const shown = families.filter((f) => !f.variants.every((v) => isHidden(v.id))).length;
  const typed = newId.trim();
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    if (!typed || models.some((m) => m.id === typed)) return;
    onSave({ customModels: [...profile.customModels, { id: typed, label: typed }] });
    setNewId('');
  };
  return (
    <section className="grid gap-3">
      <div>
        <SectionTitle>{t('engines.models')}</SectionTitle>
        <p className="text-sm text-muted-foreground">{t('engines.modelsHelp')}</p>
      </div>
      {models.length > 0 && (
        <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          {t('engines.modelCount', { shown, total: families.length })}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onSave({ hiddenModels: shown ? models.map((m) => m.id) : [] })}
          >
            {t(shown ? 'engines.hideAll' : 'engines.showAll')}
          </Button>
        </div>
      )}
      <ul className="max-h-120 divide-y overflow-x-hidden overflow-y-auto pr-2">
        {families.map(({ label, variants }) => {
          const ids = variants.map((v) => v.id);
          const others = profile.hiddenModels.filter((id) => !ids.includes(id));
          return (
            <li key={label} className="flex min-h-10 items-center gap-3">
              <span className="truncate text-sm font-medium">{label}</span>
              {ids.length > 1 ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t('agents.levelCount', { count: ids.length })}
                </span>
              ) : (
                label !== ids[0] && <code className="truncate text-xs text-muted-foreground">{ids[0]}</code>
              )}
              <span className="ml-auto flex shrink-0 items-center gap-2">
                {profile.customModels.some((m) => ids.includes(m.id)) && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('engines.removeModel', { name: label })}
                    title={t('engines.removeModel', { name: label })}
                    onClick={() =>
                      onSave({
                        customModels: profile.customModels.filter((m) => !ids.includes(m.id)),
                        hiddenModels: others,
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                )}
                <Switch
                  aria-label={t('engines.showModel', { name: label })}
                  checked={!ids.every(isHidden)}
                  onCheckedChange={(isShown) => onSave({ hiddenModels: isShown ? others : [...others, ...ids] })}
                />
              </span>
            </li>
          );
        })}
      </ul>
      <form onSubmit={add} className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field label={t('engines.customModel')}>
            <Input
              value={newId}
              maxLength={100}
              placeholder={t('engines.customModelPlaceholder')}
              onChange={(event) => setNewId(event.target.value)}
            />
          </Field>
        </div>
        <Button type="submit" variant="outline" disabled={!typed || models.some((m) => m.id === typed)}>
          <Plus />
          {t('engines.addModel')}
        </Button>
      </form>
    </section>
  );
}
