import { SUPPORTED_ENGINES } from '../api/validation.ts';
import { ISOLATIONS, RESET_POLICIES } from '../../shared/contracts.ts';
import { DEFAULT_SETTINGS } from '../db.ts';
import { engineCatalog } from '../engines/catalog.ts';
import { engineModels, engineStatuses, listProfiles, profileInfo } from '../engines/profiles.ts';
import { claudeMcpServers } from '../engines/claude-mcp.ts';
import { codexMcpServers } from '../engines/codex.ts';
import { checkForUpdate, currentVersion, getLatestVersion } from '../update-check.ts';
import { on } from '../http/router.ts';

on('GET', '/api/meta', async () => {
  // The startup check is usually still in flight when the first page loads; wait for it (it times out on its own).
  await checkForUpdate();
  return {
    version: currentVersion,
    latestVersion: getLatestVersion(),
    engines: engineCatalog(SUPPORTED_ENGINES),
    engineProfiles: listProfiles().map(profileInfo),
    isolations: ISOLATIONS,
    resetPolicies: RESET_POLICIES,
    claudeMcpServers: Object.keys(claudeMcpServers()).sort(),
    codexMcpServers: codexMcpServers().sort(),
    defaults: DEFAULT_SETTINGS,
  };
});

on('GET', '/api/engines/models', () => engineModels());

on('GET', '/api/engines/status', (req) =>
  engineStatuses(new URL(req.url ?? '/', 'http://localhost').searchParams.has('refresh')),
);
