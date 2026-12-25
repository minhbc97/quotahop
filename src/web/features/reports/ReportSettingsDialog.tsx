import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useHub } from '@/lib/hub';
import { api, REPORT_KINDS, type ReportSettings } from '@/lib/api';
import { t } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, SwitchField } from '@/components/shared';

/** Radix Select has no empty value, so "no writer" needs its own. */
const NO_WRITER = 'none';

export function ReportSettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const h = useHub();
  const saved = h.ws?.settings.reports;
  const [form, setForm] = useState<ReportSettings | null>(saved ?? null);
  useEffect(() => {
    if (open && saved) setForm(saved);
  }, [open, saved]);
  if (!h.ws || !form) return null;
  const wsId = h.ws.id;
  const isSprintScheduled = form.scheduled.sprint;
  const save = async () => {
    const result = await h.attempt(
      () => api.updateWorkspace(wsId, { settings: { reports: form } }),
      t('reports.settingsSaved'),
    );
    if (result) {
      await h.reload();
      onOpenChange(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('reports.settingsTitle')}</DialogTitle>
          <DialogDescription>{t('reports.settingsDescription')}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset className="grid gap-2.5">
            <legend className="mb-2 text-sm text-muted-foreground">{t('reports.scheduledKinds')}</legend>
            {REPORT_KINDS.map((kind) => (
              <SwitchField
                key={kind}
                label={t(`reports.schedule.${kind}`)}
                checked={form.scheduled[kind]}
                onChange={(checked) => setForm({ ...form, scheduled: { ...form.scheduled, [kind]: checked } })}
              />
            ))}
          </fieldset>
          <Field label={t('reports.closingTime')} isRequired>
            <Input
              type="time"
              required
              className="w-36"
              value={form.time}
              onChange={(e) => setForm({ ...form, time: e.target.value })}
            />
          </Field>
          <p className="-mt-2 text-xs/5 text-muted-foreground">{t('reports.closingTimeHint')}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('reports.sprintStart')} isRequired={isSprintScheduled}>
              <Input
                type="date"
                required={isSprintScheduled}
                value={form.sprintStart}
                onChange={(e) => setForm({ ...form, sprintStart: e.target.value })}
              />
            </Field>
            <Field label={t('reports.sprintDays')} isRequired>
              <Input
                type="number"
                min="1"
                max="90"
                required
                value={form.sprintDays}
                onChange={(e) => setForm({ ...form, sprintDays: Number(e.target.value) })}
              />
            </Field>
          </div>
          <Field label={t('reports.writer')}>
            <Select
              value={form.writerId || NO_WRITER}
              onValueChange={(v) => setForm({ ...form, writerId: v === NO_WRITER ? '' : v })}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_WRITER}>{t('reports.noWriterOption')}</SelectItem>
                {h.agents.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('reports.writerNote')}>
            <Textarea
              rows={3}
              placeholder={t('reports.writerNotePlaceholder')}
              value={form.writerNote}
              disabled={!form.writerId}
              onChange={(e) => setForm({ ...form, writerNote: e.target.value })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <Field label={t('reports.jiraUrl')} isRequired={!!form.jiraProjects.trim()}>
              <Input
                type="url"
                required={!!form.jiraProjects.trim()}
                placeholder="https://acme.atlassian.net/browse/"
                value={form.jiraUrl}
                onChange={(e) => setForm({ ...form, jiraUrl: e.target.value })}
              />
            </Field>
            <Field label={t('reports.jiraProjects')}>
              <Input
                placeholder="SCRUM"
                value={form.jiraProjects}
                onChange={(e) => setForm({ ...form, jiraProjects: e.target.value })}
              />
            </Field>
          </div>
          <p className="-mt-2 text-xs/5 text-muted-foreground">{t('reports.jiraHint')}</p>
          <Button type="submit" className="w-fit">
            <Save />
            {t('reports.saveSettings')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
