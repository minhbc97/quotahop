import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ENGINE,
  ENGINES,
  type Engine,
  type EngineDefaults,
  type EngineArgPreset,
  type EngineInfo,
  type EngineStatus,
  type EngineModel,
} from '../../shared/contracts.ts';
import { DATA_DIR } from '../db.ts';
import { OPENROUTER_API_KEY_ENV } from './openrouter.ts';

/** Edit this file to add or replace models per engine without a code change: {"claude":[{"id":"...","label":"..."}]} */
const MODELS_OVERRIDE_FILE = join(DATA_DIR, 'models.json');
const WHICH_TIMEOUT_MS = 3000;
const VERSION_TIMEOUT_MS = 3000;
const STATUS_CACHE_MS = 60_000;
let statusCache: { at: number; statuses: Promise<EngineStatus[]> } | null = null;

/**
 * Built-in lists are a floor so the picker is never empty; the model field stays free text, so an outdated
 * list only costs a typed id. Empty model id = the CLI's own default (not listed here, the UI adds it).
 */
const BUILT_IN: Record<Engine, Omit<EngineInfo, 'id' | 'supported' | 'installed' | 'configured'>> = {
  [ENGINE.claude]: {
    label: 'Claude Code',
    defaultCommand: 'claude',
    installUrl: 'https://docs.claude.com/en/docs/claude-code/setup',
    loginCommand: 'claude',
    // Headless turns cannot answer permission prompts.
    defaultExtraArgs: '--permission-mode acceptEdits',
    argPresets: [
      { id: 'claudeAcceptEdits', args: '--permission-mode acceptEdits', group: 'permission' },
      { id: 'claudeBypass', args: '--permission-mode bypassPermissions', group: 'permission' },
    ],
    models: [
      { id: 'claude-fable-5-2', label: 'Fable 5.2' },
      { id: 'claude-opus-5-5', label: 'Opus 5.5' },
      { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' },
      { id: 'claude-haiku-5-5', label: 'Haiku 5.5' },
    ],
  },
  [ENGINE.codex]: {
    label: 'Codex',
    defaultCommand: 'codex',
    installUrl: 'https://developers.openai.com/codex/cli',
    loginCommand: 'codex login',
    // codex exec is read-only by default; agents must edit files and write to their outbox.
    // On Windows the "elevated" sandbox hangs every shell command when its admin setup is missing; the unelevated
    // one works without setup. Set per agent so the user's global ~/.codex/config.toml stays untouched.
    defaultExtraArgs:
      '-c sandbox_mode="workspace-write"' + (process.platform === 'win32' ? ' -c windows.sandbox="unelevated"' : ''),
    argPresets: [
      { id: 'codexWorkspaceWrite', args: '-c sandbox_mode="workspace-write"', group: 'sandbox' },
      { id: 'codexFullAccess', args: '-c sandbox_mode="danger-full-access"', group: 'sandbox' },
      ...(process.platform === 'win32'
        ? [{ id: 'codexUnelevated', args: '-c windows.sandbox="unelevated"' } satisfies EngineArgPreset]
        : []),
      { id: 'codexNoPlugins', args: '--disable plugins' },
    ],
    models: [
      { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra' },
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol' },
      { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra' },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna' },
    ],
  },
  [ENGINE.antigravity]: {
    label: 'Antigravity',
    defaultCommand: 'agy',
    installUrl: 'https://antigravity.google/docs/cli/install',
    // The first run asks for a Google sign-in; there is no separate login command.
    loginCommand: 'agy',
    defaultExtraArgs: '--mode accept-edits',
    argPresets: [
      { id: 'agyAcceptEdits', args: '--mode accept-edits', group: 'permission' },
      { id: 'agySkipPermissions', args: '--dangerously-skip-permissions', group: 'permission' },
    ],
    models: [
      { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon · Medium' },
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon · High' },
      { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon · Medium' },
      { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen · High' },
    ],
  },
  [ENGINE.cursor]: {
    label: 'Cursor',
    defaultCommand: 'agent',
    installUrl: 'https://cursor.com/docs/cli',
    loginCommand: 'agent login',
    defaultExtraArgs: '--trust --force',
    argPresets: [
      { id: 'cursorTrust', args: '--trust' },
      { id: 'cursorForce', args: '--force' },
      { id: 'cursorApproveMcps', args: '--approve-mcps' },
    ],
    models: [],
  },
  [ENGINE.openrouter]: {
    label: 'OpenRouter',
    defaultCommand: '',
    defaultExtraArgs: '',
    installUrl: null,
    loginCommand: null,
    models: [],
    argPresets: [],
  },
  [ENGINE.custom]: {
    label: 'Custom',
    defaultCommand: '',
    defaultExtraArgs: '',
    installUrl: null,
    loginCommand: null,
    models: [],
    argPresets: [],
  },
};

export function engineCatalog(supported: readonly Engine[]): EngineInfo[] {
  const overrides = readOverrides();
  return ENGINES.map((id) => {
    const base = BUILT_IN[id];
    return {
      id,
      label: base.label,
      supported: supported.includes(id),
      defaultCommand: base.defaultCommand,
      defaultExtraArgs: base.defaultExtraArgs,
      installUrl: base.installUrl,
      loginCommand: base.loginCommand,
      installed: id === ENGINE.openrouter ? null : base.defaultCommand ? isOnPath(base.defaultCommand) : null,
      configured: id === ENGINE.openrouter ? Boolean(process.env[OPENROUTER_API_KEY_ENV]?.trim()) : null,
      models: overrides[id] ?? base.models,
      argPresets: base.argPresets,
    };
  });
}

/** Read CLI availability and versions without inspecting any sign-in or credential files. */
export function engineStatuses(supported: readonly Engine[], refresh = false): Promise<EngineStatus[]> {
  if (!refresh && statusCache && Date.now() - statusCache.at < STATUS_CACHE_MS) return statusCache.statuses;
  const statuses = Promise.all(
    engineCatalog(supported).map(
      (engine) =>
        new Promise<EngineStatus>((resolve) => {
          if (!engine.defaultCommand || engine.installed !== true) {
            resolve({ engine: engine.id, installed: engine.installed, version: null });
            return;
          }
          execFile(
            engine.defaultCommand,
            ['--version'],
            { timeout: VERSION_TIMEOUT_MS, windowsHide: true, shell: process.platform === 'win32' },
            (error, stdout) => {
              resolve({
                engine: engine.id,
                installed: engine.installed,
                version: error ? null : (stdout.trim().split(/\r?\n/)[0]?.slice(0, 100) ?? null),
              });
            },
          );
        }),
    ),
  );
  statusCache = { at: Date.now(), statuses };
  statuses.catch(() => (statusCache = null));
  return statuses;
}

/** A broken override file must not empty the pickers: invalid content falls back to the built-in lists. */
function readOverrides(): Partial<Record<Engine, EngineModel[]>> {
  if (!existsSync(MODELS_OVERRIDE_FILE)) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(MODELS_OVERRIDE_FILE, 'utf8').replace(/^﻿/, ''));
  } catch (err) {
    console.error(`ignoring ${MODELS_OVERRIDE_FILE}: ${(err as Error).message}`);
    return {};
  }
  return parseOverrides(raw);
}

export function parseOverrides(raw: unknown): Partial<Record<Engine, EngineModel[]>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Partial<Record<Engine, EngineModel[]>> = {};
  for (const engine of ENGINES) {
    const list = (raw as Record<string, unknown>)[engine];
    if (!Array.isArray(list)) continue;
    const models = list.flatMap((m): EngineModel[] => {
      if (!m || typeof m !== 'object') return [];
      const { id, label } = m as Record<string, unknown>;
      if (typeof id !== 'string' || !id.trim()) return [];
      return [{ id: id.trim(), label: typeof label === 'string' && label.trim() ? label.trim() : id.trim() }];
    });
    if (models.length) out[engine] = models;
  }
  return out;
}

/** null = could not tell; the UI never blocks on that, it only shows a hint for a proven miss. */
function isOnPath(binary: string): boolean | null {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [binary], {
      stdio: 'ignore',
      timeout: WHICH_TIMEOUT_MS,
      windowsHide: true,
    });
    return true;
  } catch (err) {
    // where/which exit 1 when the binary is missing; anything else (timeout, no `which`) is unknown.
    return (err as { status?: number }).status === 1 ? false : null;
  }
}

/** Command and flags an agent borrows when it runs on another engine than its own (its fallback). */
export function engineDefaults(engine: Engine): Pick<EngineInfo, 'defaultCommand' | 'defaultExtraArgs'> {
  const { defaultCommand, defaultExtraArgs } = BUILT_IN[engine];
  return { defaultCommand, defaultExtraArgs };
}

export function agentCreationDefaults(
  input: Record<string, unknown>,
  defaults: EngineDefaults,
  supported: readonly Engine[],
): Record<string, unknown> {
  if (input.engine === undefined || input.engine === defaults.engine) return { ...defaults, ...input };
  const engine = supported.find((id) => id === input.engine);
  if (!engine) return input;
  const engineDefaults = BUILT_IN[engine];
  return {
    engine,
    model: '',
    command: engineDefaults.defaultCommand,
    extraArgs: engineDefaults.defaultExtraArgs,
    fallbackEngine: null,
    fallbackModel: '',
    fallbackExtraArgs: '',
    ...input,
  };
}
