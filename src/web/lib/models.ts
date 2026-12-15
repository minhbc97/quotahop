import type { EngineModel } from '../../shared/contracts.ts';

export interface ModelVariant {
  id: string;
  /** Reasoning level and speed, e.g. "High Fast"; empty for the one the CLI calls by the bare model name. */
  label: string;
}

export interface ModelFamily {
  label: string;
  variants: ModelVariant[];
  /** Picked when the user chooses the model without a level. */
  defaultId: string;
}

const VARIANT_WORD = /[\s·(]+(no thinking|thinking|extra high|xhigh|none|minimal|low|medium|high|max|fast|1m)\)?$/i;
/** Cursor's data-retention warning; it belongs to the model, not to one level of it. */
const RETENTION_NOTE = / \(NO ZDR\)$/;

/** CLIs list every level and speed of a model as a model of its own; this puts them back together, in list order. */
export function groupModels(models: EngineModel[]): ModelFamily[] {
  const families = new Map<string, ModelVariant[]>();
  for (const { id, label } of models) {
    const note = RETENTION_NOTE.exec(label)?.[0] ?? '';
    const words: string[] = [];
    let name = label.slice(0, label.length - note.length);
    for (let match = VARIANT_WORD.exec(name); match; match = VARIANT_WORD.exec(name)) {
      if (match[1]!.toLowerCase() !== '1m') words.unshift(match[1]!);
      name = name.slice(0, match.index);
    }
    const family = name + note;
    families.set(family, [...(families.get(family) ?? []), { id, label: words.join(' ') }]);
  }
  return [...families].map(([label, variants]) => ({
    label,
    variants,
    defaultId: (variants.find((v) => !v.label) ?? variants.find((v) => v.label === 'Medium') ?? variants[0]!).id,
  }));
}
