import assert from 'node:assert/strict';
import { ENGINE, ENGINES } from '../src/shared/contracts.ts';
import { agentCreationDefaults, engineCatalog, engineStatuses } from '../src/server/engines/catalog.ts';
import { settingsFields, SUPPORTED_ENGINES } from '../src/server/api/validation.ts';

const engineDefaults = {
  engine: ENGINE.codex,
  model: 'gpt-6.2-sol',
  command: 'codex',
  extraArgs: '-c sandbox_mode="workspace-write"',
  fallbackEngine: ENGINE.claude,
  fallbackModel: '',
  fallbackExtraArgs: '--permission-mode acceptEdits',
};

assert.deepEqual(settingsFields({ engineDefaults }, 'workspace-test').engineDefaults, engineDefaults);
assert.throws(
  () => settingsFields({ engineDefaults: { ...engineDefaults, engine: 'unknown' } }, 'workspace-test'),
  (error: unknown) => error instanceof Error && error.message === 'errors.fieldInvalid',
);

const claudeDefaults = {
  engine: ENGINE.claude,
  model: 'claude-sonnet-5-5',
  command: 'claude',
  extraArgs: '--permission-mode acceptEdits',
  fallbackEngine: ENGINE.codex,
  fallbackModel: '',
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
assert.throws(
  () => settingsFields({ engineDefaults: { ...engineDefaults, fallbackEngine: ENGINE.codex } }, 'workspace-test'),
  (error: unknown) => error instanceof Error && error.message === 'errors.fieldInvalid',
);
assert.throws(
  () => settingsFields({ engineDefaults: { ...engineDefaults, command: 'x'.repeat(301) } }, 'workspace-test'),
  (error: unknown) => error instanceof Error && error.message === 'errors.fieldInvalid',
);

const statuses = await engineStatuses(ENGINES);
assert.deepEqual(
  statuses.map((status) => status.engine),
  ENGINES,
);
for (const status of statuses) {
  assert.ok(status.installed === true || status.installed === false || status.installed === null);
  assert.ok(status.version === null || typeof status.version === 'string');
}
