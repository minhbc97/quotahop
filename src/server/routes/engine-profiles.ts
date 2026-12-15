import { ENGINE_HOME_ENV, FALLBACK_ENGINES, profileKey, type EngineProfile } from '../../shared/contracts.ts';
import { engineProfileFields } from '../api/validation.ts';
import { deleteProfile, listAgents, listWorkspaces, newId, saveProfile } from '../db.ts';
import { createProfileHome, removeProfileHome } from '../engines/profile-home.ts';
import { clearStatusCache, listProfiles, newProfile, profileInfo, signOut } from '../engines/profiles.ts';
import { cancelLogin, loginState, sendLoginCode, startLogin } from '../engines/sign-in.ts';
import { HttpError } from '../http/errors.ts';
import { body, str } from '../http/request.ts';
import { on } from '../http/router.ts';
import { clearUsageCache } from '../usage.ts';

const MAX_CODE_LENGTH = 4096;

function needProfile(id: string): EngineProfile {
  const profile = listProfiles().find((p) => p.id === id);
  if (!profile) throw new HttpError(404, 'errors.engineProfileNotFound');
  return profile;
}

/** Turning off or removing a profile under an agent would leave its mail with nothing to run on. */
function assertUnused(id: string) {
  const names = listWorkspaces().flatMap((ws) => {
    const { engine, engineProfile, fallbackEngine, fallbackProfile } = ws.settings.engineDefaults;
    const uses = (e: typeof fallbackEngine, profile: string) => e !== null && profileKey(e, profile) === id;
    const agents = listAgents(ws.id)
      .filter((a) => uses(a.engine, a.engineProfile) || uses(a.fallbackEngine, a.fallbackProfile))
      .map((a) => `${a.name} (${ws.name})`);
    return uses(engine, engineProfile) || uses(fallbackEngine, fallbackProfile) ? [...agents, ws.name] : agents;
  });
  if (names.length) throw new HttpError(409, 'errors.engineProfileInUse', { names: names.join(', ') });
}

function clearReadings() {
  clearStatusCache();
  clearUsageCache();
}

on('POST', '/api/engine-profiles', async (req) => {
  const b = await body(req);
  const engine = FALLBACK_ENGINES.find((e) => e === b.engine);
  if (!engine) throw new HttpError(400, 'errors.fieldInvalid', { field: 'engine' });
  if (!ENGINE_HOME_ENV[engine]) throw new HttpError(409, 'errors.engineAlreadyAdded');
  const profile = engineProfileFields(b, newProfile(engine, newId()));
  createProfileHome(engine, profile.id);
  saveProfile(profile);
  clearReadings();
  return profileInfo(profile);
});

on('PATCH', '/api/engine-profiles/:id', async (req, _r, p) => {
  const cur = needProfile(p.id!);
  const next = engineProfileFields(await body(req), cur);
  if (cur.isEnabled && !next.isEnabled) assertUnused(cur.id);
  saveProfile(next);
  clearReadings();
  return profileInfo(next);
});

on('DELETE', '/api/engine-profiles/:id', (_q, _r, p) => {
  const profile = needProfile(p.id!);
  if (profile.id === profile.engine) throw new HttpError(409, 'errors.engineProfileBuiltIn');
  assertUnused(profile.id);
  cancelLogin(profile.id);
  deleteProfile(profile.id);
  removeProfileHome(profile.engine, profile.id);
  clearReadings();
  return { ok: true };
});

on('GET', '/api/engine-profiles/:id/login', (_q, _r, p) => loginState(needProfile(p.id!).id));

on('POST', '/api/engine-profiles/:id/login', (_q, _r, p) => {
  const profile = needProfile(p.id!);
  createProfileHome(profile.engine, profile.id);
  startLogin(profile, clearReadings);
  return loginState(profile.id);
});

on('DELETE', '/api/engine-profiles/:id/login', (_q, _r, p) => {
  cancelLogin(needProfile(p.id!).id);
  return loginState(p.id!);
});

on('POST', '/api/engine-profiles/:id/login/code', async (req, _r, p) => {
  const code = str((await body(req)).code).trim();
  // One line of its input: anything with a space or line break is not a code.
  if (!code || code.length > MAX_CODE_LENGTH || /\s/.test(code))
    throw new HttpError(400, 'errors.fieldInvalid', { field: 'code' });
  if (!sendLoginCode(needProfile(p.id!).id, code)) throw new HttpError(409, 'errors.engineLoginEnded');
  return { ok: true };
});

on('POST', '/api/engine-profiles/:id/logout', async (_q, _r, p) => {
  const profile = needProfile(p.id!);
  cancelLogin(profile.id);
  const isSignedOut = await signOut(profile);
  clearReadings();
  if (!isSignedOut) throw new HttpError(502, 'errors.engineLogoutFailed', { name: profile.label });
  return { ok: true };
});
