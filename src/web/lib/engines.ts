import {
  FALLBACK_ENGINES,
  profileKey,
  type Engine,
  type EngineInfo,
  type EngineModel,
  type EngineProfile,
  type EngineProfileInfo,
  type EngineStatus,
  type EngineUsage,
  type Meta,
  USAGE_STATUS,
} from '@/lib/api';

export function profileOf(meta: Meta | null, engine: Engine | null, profile: string): EngineProfileInfo | undefined {
  return engine ? meta?.engineProfiles.find((p) => p.id === profileKey(engine, profile)) : undefined;
}

/** Profiles a picker offers: the enabled ones, and the one already chosen even when it was turned off since. */
export function pickableProfiles(meta: Meta | null, chosen: string | null): EngineProfileInfo[] {
  return (meta?.engineProfiles ?? []).filter((p) => p.isEnabled || p.id === chosen);
}

/** The stored form of a picked profile: agents keep an empty profile for the engine's built-in one. */
export const storedProfile = (p: EngineProfileInfo) => (p.isBuiltIn ? '' : p.id);

export function allModels(info: EngineInfo | undefined, profile: EngineProfile): EngineModel[] {
  const custom = profile.customModels;
  return [...(info?.models ?? []).filter((m) => !custom.some((c) => c.id === m.id)), ...custom];
}

/** The engine as one of its profiles sets it up: the profile's name, and only the models it shows. */
export function engineAs(meta: Meta | null, engine: Engine | null, profile: string): EngineInfo | undefined {
  const info = meta?.engines.find((e) => e.id === engine);
  const p = engine && FALLBACK_ENGINES.includes(engine) ? profileOf(meta, engine, profile) : undefined;
  if (!info || !p) return info;
  return {
    ...info,
    label: p.label,
    models: allModels(info, p).filter((m) => !p.hiddenModels.includes(m.id)),
  };
}

/** Not every CLI can be asked whether it is signed in; a plan reading then answers it. */
export function isSignedIn(status: EngineStatus | undefined, usage: EngineUsage | undefined): boolean | null {
  if (status?.isSignedIn != null) return status.isSignedIn;
  if (usage?.status === USAGE_STATUS.notSignedIn) return false;
  return usage?.status === USAGE_STATUS.ok || usage?.status === USAGE_STATUS.noSource ? true : null;
}
