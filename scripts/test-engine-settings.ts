/** Workspace engine defaults and engine profiles (extra accounts), without a model. Run: npm test */
import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ENGINE, FALLBACK_ENGINES } from '../src/shared/contracts.ts';

const dir = resolve('data/test-engine-settings');
rmSync(dir, { recursive: true, force: true });
process.env.HUB_DATA = dir;

const db = await import('../src/server/db.ts');
const { engineCatalog } = await import('../src/server/engines/catalog.ts');
const { profileEnv, profileHome, createProfileHome, removeProfileHome } =
  await import('../src/server/engines/profile-home.ts');
const {
  agentCreationDefaults,
  engineStatuses,
  findProfile,
  listProfiles,
  loginLine,
  newProfile,
  parseCursorModels,
  parseSignIn,
  profileInfo,
} = await import('../src/server/engines/profiles.ts');
const { groupModels } = await import('../src/web/lib/models.ts');
const { signInUrl } = await import('../src/server/engines/sign-in.ts');
const { agentFields, engineProfileFields, settingsFields, SUPPORTED_ENGINES } =
  await import('../src/server/api/validation.ts');
const { blockEngine } = await import('../src/server/availability.ts');
const { pickEngine } = await import('../src/server/bus.ts');

const hasKey = (key: string) => (error: unknown) => error instanceof Error && error.message === key;

const engineDefaults = {
  engine: ENGINE.codex,
  engineProfile: '',
  model: 'gpt-6.2-sol',
  command: 'codex',
  extraArgs: '-c sandbox_mode="workspace-write"',
  fallbackEngine: ENGINE.claude,
  fallbackProfile: '',
  fallbackModel: '',
  fallbackExtraArgs: '--permission-mode acceptEdits',
};
assert.deepEqual(settingsFields({ engineDefaults }, 'workspace-test').engineDefaults, engineDefaults);
for (const bad of [{ engine: 'unknown' }, { fallbackEngine: ENGINE.codex }, { command: 'x'.repeat(301) }])
  assert.throws(
    () => settingsFields({ engineDefaults: { ...engineDefaults, ...bad } }, 'workspace-test'),
    hasKey('errors.fieldInvalid'),
  );

const claudeDefaults = {
  ...engineDefaults,
  engine: ENGINE.claude,
  model: 'claude-sonnet-5-5',
  command: 'claude',
  extraArgs: '--permission-mode acceptEdits',
  fallbackEngine: ENGINE.codex,
  fallbackExtraArgs: '',
};
const catalog = engineCatalog(SUPPORTED_ENGINES);
const codexAgent = agentCreationDefaults(
  { name: 'BE', role: 'backend', engine: ENGINE.codex },
  claudeDefaults,
  SUPPORTED_ENGINES,
);
assert.equal(codexAgent.command, 'codex');
assert.equal(codexAgent.extraArgs, catalog.find((engine) => engine.id === ENGINE.codex)?.defaultExtraArgs);
const defaultAgent = agentCreationDefaults({ name: 'PM', role: 'planner' }, claudeDefaults, SUPPORTED_ENGINES);
assert.equal(defaultAgent.engine, ENGINE.claude);
assert.equal(defaultAgent.command, 'claude');
assert.equal(defaultAgent.extraArgs, '--permission-mode acceptEdits');

// A second Codex account: its own folder and flags, usable as an agent's engine or fallback.
const second = engineProfileFields(
  { label: 'Codex 2', extraArgs: '--disable plugins', customModels: [{ id: 'my-model' }] },
  newProfile(ENGINE.codex, 'second'),
);
assert.deepEqual(second.customModels, [{ id: 'my-model', label: 'my-model' }]);
db.saveProfile(second);
assert.deepEqual(
  listProfiles().map((p) => p.id),
  [...FALLBACK_ENGINES, 'second'],
);
assert.deepEqual(findProfile(ENGINE.codex, 'second'), second, 'saved and read back unchanged');
assert.equal(findProfile(ENGINE.claude, 'second'), undefined, 'a profile belongs to one engine');
assert.throws(
  () => engineProfileFields({ label: 'codex 2' }, newProfile(ENGINE.codex, 'third')),
  hasKey('errors.engineProfileNameExists'),
);
assert.deepEqual(profileEnv(ENGINE.codex, ''), {}, 'the built-in profile keeps the normal sign-in');
assert.deepEqual(profileEnv(ENGINE.codex, 'second'), { CODEX_HOME: join(dir, 'engine-homes', 'second') });
assert.equal(profileHome(ENGINE.antigravity, 'agy-2'), null, 'Antigravity has no folder variable');
assert.equal(profileInfo(second).isBuiltIn, false);
assert.equal(profileInfo(findProfile(ENGINE.codex, '')!).isBuiltIn, true);
assert.equal(loginLine({ ...second, command: '"C:/my tools/codex.exe"' }), '"C:/my tools/codex.exe" login');
createProfileHome(ENGINE.codex, 'second');
assert.ok(existsSync(profileHome(ENGINE.codex, 'second')!));

const ws = db.createWorkspace({ name: 'profiles', repoPath: dir });
const base = { workspaceId: ws.id, engine: ENGINE.codex, isolation: 'shared' } as const;
const dev = db.createAgent({
  ...base,
  name: 'dev',
  ...agentFields(
    { fallbackEngine: ENGINE.codex, fallbackProfile: 'second' },
    ws.id,
    db.createAgent({ ...base, name: 'x' }),
  ),
});
assert.equal(db.getAgent(dev.id)!.fallbackProfile, 'second', 'another account of the same engine is a real fallback');
assert.deepEqual(pickEngine(dev), { engine: ENGINE.codex, profile: '' });
blockEngine(ENGINE.codex, 'codex quota reached', Date.now() + 60_000);
assert.deepEqual(pickEngine(dev), { engine: ENGINE.codex, profile: 'second' }, 'only the empty account is blocked');
blockEngine('second', 'Codex 2 quota reached', Date.now() + 60_000);
assert.ok('hold' in pickEngine(dev), 'both accounts empty: the mail waits');

const same = agentFields({ engineProfile: 'second' }, ws.id, dev);
assert.deepEqual([same.fallbackEngine, same.fallbackProfile], [null, ''], 'never falls back to the same account');
const onSecond = { ...dev, engineProfile: 'second', fallbackEngine: null, fallbackProfile: '' };
assert.equal(agentFields({ engine: ENGINE.claude }, ws.id, onSecond).engineProfile, '', 'engine alone resets it');
assert.equal(agentFields({ goal: 'x' }, ws.id, onSecond).engineProfile, undefined, 'other edits leave it');
assert.throws(
  () => agentFields({ engine: ENGINE.claude, engineProfile: 'second' }, ws.id, dev),
  hasKey('errors.engineProfileUnavailable'),
);
db.saveProfile({ ...second, isEnabled: false });
assert.throws(
  () => agentFields({ engineProfile: 'second' }, ws.id, { ...dev, fallbackEngine: null, fallbackProfile: '' }),
  hasKey('errors.engineProfileUnavailable'),
);
assert.equal(agentFields({ engineProfile: 'second' }, ws.id, onSecond).engineProfile, 'second', 'a saved choice stays');

const named = agentCreationDefaults(
  { name: 'QA', engine: ENGINE.codex, engineProfile: 'second' },
  engineDefaults,
  SUPPORTED_ENGINES,
);
assert.equal(named.extraArgs, '--disable plugins', "a named profile brings its own flags, not the workspace's");

removeProfileHome(ENGINE.codex, 'second');
assert.ok(!existsSync(join(dir, 'engine-homes', 'second')));
db.deleteProfile('second');
assert.deepEqual(
  listProfiles().map((p) => p.id),
  [...FALLBACK_ENGINES],
);

assert.equal(
  signInUrl('Server on http://localhost:1455.\nGo to:\n\n\u001b[94mhttps://auth.example.com/a?b=1&c=2\u001b[0m\n'),
  'https://auth.example.com/a?b=1&c=2',
);
assert.equal(signInUrl('Go to https://auth.exam'), null, 'a link cut between two chunks is not used');

const cursorModels = parseCursorModels(
  [
    'Available models',
    '',
    'auto - Auto (current, default)',
    'grok-4.7-low - Grok 4.7 Low',
    'grok-4.7-medium - Grok 4.7 Medium',
    'grok-4.7-high-fast - Grok 4.7 High Fast\u200b\u200b',
    'claude-opus-5-5-medium - Claude Opus 5.5 1M',
    'claude-opus-5-5-xhigh - Claude Opus 5.5 1M Extra High',
    'claude-fable-5-2-max - Claude Fable 5.2 1M Max (NO ZDR)',
    'claude-haiku-5-5-low - Claude Haiku 5.5 Low No Thinking',
    '',
    "Tip: use --model <id> to switch, e.g. --model 'a[b=1]'.",
  ].join('\n'),
);
assert.equal(cursorModels.length, 8, 'headings and the tip are not models');
assert.deepEqual(
  groupModels(cursorModels).map((f) => [f.label, f.defaultId, f.variants.map((v) => v.label)]),
  [
    ['Auto', 'auto', ['']],
    ['Grok 4.7', 'grok-4.7-medium', ['Low', 'Medium', 'High Fast']],
    ['Claude Opus 5.5', 'claude-opus-5-5-medium', ['', 'Extra High']],
    ['Claude Fable 5.2 (NO ZDR)', 'claude-fable-5-2-max', ['Max']],
    ['Claude Haiku 5.5', 'claude-haiku-5-5-low', ['Low No Thinking']],
  ],
);
assert.deepEqual(
  groupModels([
    { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon · High' },
    { id: 'my-model-high', label: 'my-model-high' },
  ]).map((f) => f.label),
  ['Gemini 4 Neon', 'my-model-high'],
  'a bare id is never cut',
);

// Account names in the answers are never kept.
const signedIn = { code: 0, out: '{"loggedIn":true,"email":"a@b.c","subscriptionType":"max"}' };
assert.deepEqual(parseSignIn(ENGINE.claude, signedIn), { isSignedIn: true, plan: 'max' });
assert.equal(parseSignIn(ENGINE.claude, { code: 1, out: 'unknown command' }).isSignedIn, null);
assert.equal(parseSignIn(ENGINE.codex, { code: 1, out: 'Not logged in' }).isSignedIn, false);
assert.equal(parseSignIn(ENGINE.codex, { code: 2, out: 'unrecognized subcommand' }).isSignedIn, null);
assert.equal(parseSignIn(ENGINE.cursor, { code: 0, out: '{"isAuthenticated":true}' }).isSignedIn, true);
assert.equal(parseSignIn(ENGINE.cursor, { code: 0, out: '{"isAuthenticated":false}' }).isSignedIn, false);
assert.equal(parseSignIn(ENGINE.cursor, null).isSignedIn, null);

const statuses = await engineStatuses();
assert.deepEqual(
  statuses.map((status) => status.profile),
  [...FALLBACK_ENGINES],
);
for (const status of statuses) {
  assert.ok(status.installed === true || status.installed === false || status.installed === null);
  assert.ok(status.version === null || typeof status.version === 'string');
}
db.openDb().close();
rmSync(dir, { recursive: true, force: true });
console.log('Engine settings and profiles checks passed.');
