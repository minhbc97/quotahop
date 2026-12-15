import { Field, SwitchField } from '@/components/shared';
import { Input } from '@/components/ui/input';
import { hasArgs, toggleArgPreset, type EngineInfo } from '@/lib/api';
import { t } from '@/lib/i18n';

/** Saves on blur, and only when the text changed. */
export function TextRow({
  label,
  description,
  value,
  onSave,
}: {
  label: string;
  description?: string;
  value: string;
  onSave: (value: string) => void;
}) {
  return (
    <Field label={label} description={description} layout="row">
      <Input
        key={value}
        defaultValue={value}
        onBlur={(event) => {
          if (event.target.value !== value) onSave(event.target.value);
        }}
      />
    </Field>
  );
}

export function PresetRows({
  engine,
  value,
  onChange,
}: {
  engine: EngineInfo;
  value: string;
  onChange: (value: string) => void;
}) {
  return engine.argPresets.map((preset) => (
    <SwitchField
      key={preset.id}
      layout="row"
      className="w-full justify-between border-b py-4"
      label={t(`agents.argPreset.${preset.id}`)}
      checked={hasArgs(value, preset.args)}
      onChange={(checked) => onChange(toggleArgPreset(value, preset, engine.argPresets, checked))}
    />
  ));
}
