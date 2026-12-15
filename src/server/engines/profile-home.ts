import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ENGINE_HOME_ENV, type Engine } from '../../shared/contracts.ts';
import { DATA_DIR } from '../db.ts';

/** Folder an added profile keeps its account in; null when it uses the CLI's normal one. The hub never reads sign-ins in it. */
export function profileHome(engine: Engine, profile: string): string | null {
  return profile && profile !== engine && ENGINE_HOME_ENV[engine] ? join(DATA_DIR, 'engine-homes', profile) : null;
}

export function profileEnv(engine: Engine, profile: string): Record<string, string> {
  const home = profileHome(engine, profile);
  return home ? { [ENGINE_HOME_ENV[engine]!]: home } : {};
}

/** Codex refuses to start when its folder does not exist. */
export function createProfileHome(engine: Engine, profile: string): void {
  const home = profileHome(engine, profile);
  if (home) mkdirSync(home, { recursive: true, mode: 0o700 });
}

export function removeProfileHome(engine: Engine, profile: string): void {
  const home = profileHome(engine, profile);
  if (home) rmSync(home, { recursive: true, force: true, maxRetries: 3 });
}
