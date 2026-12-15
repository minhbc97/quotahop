import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import {
  ENGINE,
  FALLBACK_ENGINES,
  profileKey,
  type Engine,
  type EngineDefaults,
  type EngineModel,
  type EngineModels,
  type EngineProfile,
  type EngineProfileInfo,
  type EngineStatus,
} from '../../shared/contracts.ts';
import { listSavedProfiles } from '../db.ts';
import { engineBuiltIn, hasModelOverride, isOnPath } from './catalog.ts';
import { profileEnv } from './profile-home.ts';

const IS_WINDOWS = process.platform === 'win32';
const STATUS_TIMEOUT_MS = 10_000;
const STATUS_CACHE_MS = 60_000;
const SIGN_IN_ARGS: Partial<Record<Engine, string[]>> = {
  [ENGINE.claude]: ['auth', 'status', '--json'],
  [ENGINE.codex]: ['login', 'status'],
  [ENGINE.antigravity]: ['login', '--status'],
  [ENGINE.cursor]: ['status', '--format', 'json'],
};

let statusCache: { at: number; statuses: Promise<EngineStatus[]> } | null = null;
/** Model lists change with the account, so they are dropped together with its status. */
export const clearStatusCache = () => {
  statusCache = null;
  modelsCache = null;
};

const MODELS_CACHE_MS = 10 * 60_000;
let modelsCache: { at: number; models: Promise<EngineModels> } | null = null;

/** Models as the signed-in CLI lists them, for engines whose list is too long and changes too often to ship. */
export function engineModels(): Promise<EngineModels> {
  if (modelsCache && Date.now() - modelsCache.at < MODELS_CACHE_MS) return modelsCache.models;
  const read = async (): Promise<EngineModels> => {
    const p = findProfile(ENGINE.cursor, '');
    if (!p?.isEnabled || hasModelOverride(ENGINE.cursor)) return {};
    const models = parseCursorModels((await ask(p, ['models'])).out);
    // Nothing came back (signed out, offline): ask again next time instead of keeping an empty list.
    if (!models.length) modelsCache = null;
    return models.length ? { [ENGINE.cursor]: models } : {};
  };
  modelsCache = { at: Date.now(), models: read() };
  return modelsCache.models;
}

/** Lines such as "grok-4.7-low - Grok 4.7 Low"; the mark of the current default is dropped. */
export function parseCursorModels(out: string): EngineModel[] {
  return out.split(/\r?\n/).flatMap((line) => {
    const match = /^(\S+) - (.+)$/.exec(line.replace(/\u200b/g, '').trim());
    return match ? [{ id: match[1]!, label: match[2]!.replace(/ \((?:current|default|, )+\)$/, '') }] : [];
  });
}

/** Built-in profiles first, in engine order, then the ones the user added. */
export function listProfiles(): EngineProfile[] {
  const saved = listSavedProfiles();
  const builtIn = FALLBACK_ENGINES.map((engine) => saved.find((p) => p.id === engine) ?? newProfile(engine, engine));
  return [...builtIn, ...saved.filter((p) => p.id !== p.engine)];
}

export function newProfile(engine: Engine, id: string): EngineProfile {
  const { label, defaultCommand, defaultExtraArgs } = engineBuiltIn(engine);
  return {
    id,
    engine,
    label,
    command: defaultCommand,
    extraArgs: defaultExtraArgs,
    isEnabled: true,
    hiddenModels: [],
    customModels: [],
  };
}

export function findProfile(engine: Engine, profile: string): EngineProfile | undefined {
  const id = profileKey(engine, profile);
  return listProfiles().find((p) => p.id === id && p.engine === engine);
}

/** The engine's own sign-in command, run with this profile's command. */
export function loginLine(p: EngineProfile): string | null {
  const { loginCommand, defaultCommand } = engineBuiltIn(p.engine);
  return loginCommand && p.command + loginCommand.slice(defaultCommand.length);
}

export function profileInfo(p: EngineProfile): EngineProfileInfo {
  return {
    ...p,
    isBuiltIn: p.id === p.engine,
  };
}

const SIGN_OUT_ARGS: Partial<Record<Engine, string[]>> = {
  [ENGINE.claude]: ['auth', 'logout'],
  [ENGINE.codex]: ['logout'],
  [ENGINE.antigravity]: ['logout'],
  [ENGINE.cursor]: ['logout'],
};

/** Signs out through the CLI itself; false when it refused or did not answer. */
export async function signOut(p: EngineProfile): Promise<boolean> {
  const args = SIGN_OUT_ARGS[p.engine];
  return !!args && (await ask(p, args)).code === 0;
}

/** Availability, version and sign-in of every profile, as the CLIs themselves report it. */
export function engineStatuses(refresh = false): Promise<EngineStatus[]> {
  if (!refresh && statusCache && Date.now() - statusCache.at < STATUS_CACHE_MS) return statusCache.statuses;
  if (refresh) modelsCache = null;
  const installed = new Map<string, boolean | null>();
  const statuses = Promise.all(
    listProfiles().map(async (p): Promise<EngineStatus> => {
      if (!installed.has(p.command))
        installed.set(p.command, existsSync(p.command.replaceAll('"', '')) || isOnPath(p.command));
      const status = { engine: p.engine, profile: p.id, installed: installed.get(p.command) ?? null };
      if (status.installed !== true) return { ...status, version: null, isSignedIn: null, plan: null };
      const signInArgs = SIGN_IN_ARGS[p.engine];
      const [version, signIn] = await Promise.all([
        ask(p, ['--version']),
        signInArgs ? ask(p, signInArgs) : Promise.resolve(null),
      ]);
      return {
        ...status,
        version: version.code === 0 ? (version.out.trim().split(/\r?\n/)[0]?.slice(0, 100) ?? null) : null,
        ...parseSignIn(p.engine, signIn),
      };
    }),
  );
  statusCache = { at: Date.now(), statuses };
  statuses.catch(clearStatusCache);
  return statuses;
}

interface Answer {
  /** Null when the CLI did not answer (not started, or timed out). */
  code: number | null;
  out: string;
}

function ask(p: EngineProfile, args: string[]): Promise<Answer> {
  return new Promise((resolve) => {
    const child = execFile(
      p.command,
      args,
      {
        timeout: STATUS_TIMEOUT_MS,
        windowsHide: true,
        shell: IS_WINDOWS,
        env: { ...process.env, ...profileEnv(p.engine, p.id) },
      },
      (error, stdout, stderr) =>
        resolve({
          code: error ? (typeof error.code === 'number' ? error.code : null) : 0,
          // With FORCE_COLOR in the hub's environment, CLIs color their answers even when piped.
          out: stripVTControlCharacters(stdout || stderr),
        }),
    );
    child.stdin?.end();
  });
}

/** The account's name and email in these answers are dropped; only whether it is signed in and its plan are kept. */
export function parseSignIn(engine: Engine, answer: Answer | null): Pick<EngineStatus, 'isSignedIn' | 'plan'> {
  if (!answer || answer.code === null) return { isSignedIn: null, plan: null };
  if (engine === ENGINE.claude || engine === ENGINE.cursor) {
    try {
      const { loggedIn, isAuthenticated, subscriptionType } = JSON.parse(answer.out) as Record<string, unknown>;
      const isSignedIn = loggedIn ?? isAuthenticated;
      return {
        isSignedIn: typeof isSignedIn === 'boolean' ? isSignedIn : null,
        plan: typeof subscriptionType === 'string' ? subscriptionType : null,
      };
    } catch {
      return { isSignedIn: null, plan: null };
    }
  }
  // An older Codex without this command also fails, so only its own wording counts as signed out.
  if (engine === ENGINE.codex && answer.code !== 0)
    return { isSignedIn: /not logged in/i.test(answer.out) ? false : null, plan: null };
  return { isSignedIn: answer.code === 0, plan: null };
}

/** What a new agent starts with: the workspace defaults, or the set-up of the engine or profile the request names. */
export function agentCreationDefaults(
  input: Record<string, unknown>,
  defaults: EngineDefaults,
  supported: readonly Engine[],
): Record<string, unknown> {
  const engine = input.engine === undefined ? defaults.engine : supported.find((id) => id === input.engine);
  if (!engine) return input;
  const named = typeof input.engineProfile === 'string' ? input.engineProfile : undefined;
  const isDefault =
    engine === defaults.engine &&
    (named === undefined || profileKey(engine, named) === profileKey(engine, defaults.engineProfile));
  if (isDefault) return { ...defaults, ...input };
  const setUp = findProfile(engine, named ?? '') ?? newProfile(engine, engine);
  return {
    engine,
    engineProfile: '',
    model: '',
    command: setUp.command,
    extraArgs: setUp.extraArgs,
    fallbackEngine: null,
    fallbackProfile: '',
    fallbackModel: '',
    fallbackExtraArgs: '',
    ...input,
  };
}
