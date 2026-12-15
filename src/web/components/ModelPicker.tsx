import { useState } from 'react';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ENGINE, type EngineInfo } from '@/lib/api';
import { t } from '@/lib/i18n';
import { groupModels } from '@/lib/models';
import { cn } from '@/lib/utils';

export function ModelPicker({
  engine,
  value,
  onChange,
}: {
  engine: EngineInfo | undefined;
  value: string;
  onChange: (model: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const models = engine?.models ?? [];
  const families = groupModels(models);
  const chosen = families.find((f) => f.variants.some((v) => v.id === value));
  const levels = chosen && chosen.variants.length > 1 ? chosen.variants : [];
  const typed = search.trim();
  const isTypedNew = !!typed && !models.some((m) => m.id === typed);
  const pick = (model: string) => {
    onChange(model);
    setOpen(false);
    setSearch('');
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal">
          <span className="truncate">
            {value
              ? (models.find((m) => m.id === value)?.label ?? value)
              : engine?.id === ENGINE.openrouter
                ? t('agents.openRouterModelPlaceholder')
                : t('agents.cliDefault')}
          </span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className={cn('p-0', levels.length ? 'grid w-130 grid-cols-[minmax(0,1fr)_12rem] gap-0' : 'w-80')}
        align="end"
      >
        <Command>
          <CommandInput placeholder={t('agents.searchOrTypeModel')} value={search} onValueChange={setSearch} />
          <CommandList>
            {!isTypedNew && <CommandEmpty>{t('agents.noModelMatch')}</CommandEmpty>}
            <CommandGroup>
              <CommandItem value={t('agents.cliDefault')} onSelect={() => pick('')}>
                <Check className={cn(value ? 'opacity-0' : 'opacity-100')} />
                {t('agents.cliDefault')}
              </CommandItem>
              {families.map((family) => (
                <CommandItem
                  key={family.label}
                  value={family.label}
                  keywords={family.variants.map((v) => v.id)}
                  // A model with levels keeps the list open, so its level can be chosen next.
                  onSelect={() => (family.variants.length > 1 ? onChange(family.defaultId) : pick(family.defaultId))}
                >
                  <Check className={cn(family === chosen ? 'opacity-100' : 'opacity-0')} />
                  <span className="min-w-0 flex-1 truncate">{family.label}</span>
                  {family.variants.length > 1 && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {t('agents.levelCount', { count: family.variants.length })}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
            {isTypedNew && (
              <CommandGroup forceMount>
                <CommandItem forceMount value={`use:${typed}`} onSelect={() => pick(typed)}>
                  <Plus />
                  {t('agents.useModel', { model: typed })}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
        {levels.length > 0 && (
          <div className="flex min-h-0 flex-col border-l">
            <p className="border-b px-3 py-2.5 text-sm text-muted-foreground">{t('agents.reasoning')}</p>
            <ul className="max-h-72 overflow-y-auto p-1">
              {levels.map((level) => (
                <li key={level.id}>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-pressed={level.id === value}
                    className="w-full justify-between font-normal"
                    onClick={() => pick(level.id)}
                  >
                    {level.label || t('common.default')}
                    {level.id === value && <Check />}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
