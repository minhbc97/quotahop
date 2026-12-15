import { spawn, type ChildProcess } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';
import { ENGINE, LOGIN_STATUS, type EngineLogin, type EngineProfile } from '../../shared/contracts.ts';
import { killTree } from '../runner.ts';
import { OPENROUTER_API_KEY_ENV } from './openrouter.ts';
import { profileEnv } from './profile-home.ts';
import { loginLine } from './profiles.ts';

const IS_WINDOWS = process.platform === 'win32';
const LOGIN_TIMEOUT_MS = 10 * 60_000;
const MAX_OUTPUT = 64 * 1024;

interface Flow extends EngineLogin {
  child: ChildProcess;
}

/** The last sign-in of each profile. The CLI opens the web page and keeps the account; its output is never logged. */
const flows = new Map<string, Flow>();

process.on('exit', () => flows.forEach((flow) => isRunning(flow) && killTree(flow.child.pid)));

const isRunning = (flow: EngineLogin) => flow.status === LOGIN_STATUS.running;

export function loginState(id: string): EngineLogin {
  const flow = flows.get(id);
  return flow
    ? { status: flow.status, url: flow.url, acceptsCode: flow.acceptsCode }
    : { status: LOGIN_STATUS.idle, url: null, acceptsCode: false };
}

/** Runs the CLI's own sign-in in the background; `onEnd` is called once it may have changed the account. */
export function startLogin(p: EngineProfile, onEnd: () => void): void {
  const command = loginLine(p);
  const current = flows.get(p.id);
  if (!command || (current && isRunning(current))) return;
  const env = { ...process.env, ...profileEnv(p.engine, p.id) };
  delete env[OPENROUTER_API_KEY_ENV];
  const child = spawn(command, { shell: true, windowsHide: true, detached: !IS_WINDOWS, env });
  // Claude's printed link ends on a page that shows a code, unlike the one it opens itself.
  const flow: Flow = {
    child,
    status: LOGIN_STATUS.running,
    url: null,
    acceptsCode: p.engine === ENGINE.claude,
  };
  flows.set(p.id, flow);

  let output = '';
  const read = (chunk: Buffer) => {
    if (flow.url || output.length > MAX_OUTPUT) return;
    output += chunk.toString('utf8');
    flow.url = signInUrl(output);
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  child.stdin.on('error', () => {}); // the CLI may exit before a code is sent
  const timer = setTimeout(() => killTree(child.pid), LOGIN_TIMEOUT_MS);
  const end = (isDone: boolean) => {
    clearTimeout(timer);
    if (!isRunning(flow)) return;
    flow.status = isDone ? LOGIN_STATUS.done : LOGIN_STATUS.failed;
    flow.url = null;
    onEnd();
  };
  child.on('error', () => end(false));
  child.on('close', (code) => end(code === 0));
}

export function cancelLogin(id: string): void {
  const flow = flows.get(id);
  flows.delete(id);
  if (flow && isRunning(flow)) killTree(flow.child.pid);
}

/** Hands the one-time code to the CLI; false when no sign-in is waiting for one. */
export function sendLoginCode(id: string, code: string): boolean {
  const flow = flows.get(id);
  if (!flow || !isRunning(flow) || !flow.acceptsCode) return false;
  flow.child.stdin?.write(`${code}\n`);
  return true;
}

/** The first complete https link a CLI printed; one still being written has no whitespace after it yet. */
export function signInUrl(output: string): string | null {
  return /https:\/\/[^\s"'<>]+(?=\s)/.exec(stripVTControlCharacters(output))?.[0] ?? null;
}
