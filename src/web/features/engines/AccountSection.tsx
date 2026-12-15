import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, LoaderCircle, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmButton, Field, SectionTitle } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  api,
  LOGIN_STATUS,
  type EngineInfo,
  type EngineLogin,
  type EngineProfileInfo,
  type EngineStatus,
  type EngineUsage,
} from '@/lib/api';
import { isSignedIn } from '@/lib/engines';
import { useHub } from '@/lib/hub';
import { t } from '@/lib/i18n';
import { qk } from '@/lib/query';

const LOGIN_POLL_MS = 1000;

/** The next thing an engine needs before agents can use it: install it, sign in on the web, or nothing but sign out. */
export function AccountSection({
  profile,
  info,
  status,
  usage,
}: {
  profile: EngineProfileInfo;
  info: EngineInfo | undefined;
  status: EngineStatus | undefined;
  usage: EngineUsage | undefined;
}) {
  const h = useHub();
  const queryClient = useQueryClient();
  const recheck = useMutation({
    mutationFn: () => api.engineStatuses(true),
    onSuccess: (statuses) => {
      queryClient.setQueryData(qk.engineStatuses, statuses);
      void queryClient.invalidateQueries({ queryKey: qk.usage });
      void queryClient.invalidateQueries({ queryKey: qk.engineModels });
    },
    onError: (error) => toast.error(error.message),
  });
  const loginKey = qk.engineLogin(profile.id);
  const login = useQuery({
    queryKey: loginKey,
    queryFn: () => api.engineLogin(profile.id),
    refetchInterval: (query) => (query.state.data?.status === LOGIN_STATUS.running ? LOGIN_POLL_MS : false),
  });
  const setLogin = (state: EngineLogin) => queryClient.setQueryData(loginKey, state);
  const signOut = useMutation({
    mutationFn: () => api.logoutEngine(profile.id),
    onSuccess: () => toast.success(t('engines.signedOutDone', { name: profile.label })),
    onError: (error) => toast.error(error.message),
    onSettled: () => recheck.mutateAsync().catch(() => {}),
  });

  const loginStatus = login.data?.status;
  const isRunning = loginStatus === LOGIN_STATUS.running;
  // The CLI finishes in the background, so its account is read again the moment it stops.
  const wasRunning = useRef(false);
  const { mutate: recheckNow } = recheck;
  useEffect(() => {
    if (wasRunning.current && !isRunning) recheckNow();
    wasRunning.current = isRunning;
  }, [isRunning, recheckNow]);

  const signedIn = isSignedIn(status, usage);

  if (status?.installed === false)
    return (
      <section className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <SectionTitle>{t('engines.installTitle')}</SectionTitle>
          <p className="text-sm text-muted-foreground">
            {t('engines.installHelp', { name: info?.label, command: profile.command })}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" disabled={recheck.isPending} onClick={() => recheck.mutate()}>
            <RefreshCw className={recheck.isPending ? 'animate-spin' : undefined} />
            {t('engines.checkAgain')}
          </Button>
          {info?.installUrl && (
            <Button asChild>
              <a href={info.installUrl} target="_blank" rel="noreferrer">
                <ExternalLink />
                {t('engines.installGuide')}
              </a>
            </Button>
          )}
        </div>
      </section>
    );

  const isChecking = !status || recheck.isPending;
  const state = isRunning
    ? 'engines.signInRunning'
    : isChecking
      ? 'engines.checking'
      : signedIn
        ? 'engines.signedInHelp'
        : loginStatus === LOGIN_STATUS.failed
          ? 'engines.signInFailed'
          : signedIn === null
            ? 'engines.signInUnknown'
            : 'engines.signedOutHelp';
  // Only a folder of its own keeps a sign-out from reaching the CLI the user runs outside the hub.
  const signOutHelp = profile.isBuiltIn ? 'engines.signOutSharedHelp' : 'engines.signOutOwnHelp';
  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <SectionTitle>{t('engines.account')}</SectionTitle>
          <p role="status" className="text-sm text-muted-foreground">
            {t(state)} {!profile.isBuiltIn && t('engines.ownSignIn', { name: info?.label })}
          </p>
        </div>
        {isRunning ? (
          <Button
            variant="outline"
            onClick={() => void h.attempt(async () => setLogin(await api.cancelEngineLogin(profile.id)))}
          >
            <LoaderCircle className="animate-spin" />
            {t('engines.cancelSignIn')}
          </Button>
        ) : signedIn ? (
          <ConfirmButton
            title={t('engines.signOutTitle', { name: profile.label })}
            description={t(signOutHelp, { name: info?.label })}
            action={t('engines.signOut')}
            variant="outline"
            disabled={isChecking || signOut.isPending}
            onConfirm={() => signOut.mutate()}
          >
            <LogOut />
            {t('engines.signOut')}
          </ConfirmButton>
        ) : status ? (
          <Button
            disabled={isChecking}
            onClick={() => void h.attempt(async () => setLogin(await api.startEngineLogin(profile.id)))}
          >
            <LogIn />
            {t('engines.signIn')}
          </Button>
        ) : null}
      </div>
      {isRunning && login.data?.url && (
        <SignInPage profileId={profile.id} url={login.data.url} acceptsCode={login.data.acceptsCode} />
      )}
    </section>
  );
}

/** For when the CLI could not open the browser itself, or the account lives in another browser. */
function SignInPage({ profileId, url, acceptsCode }: { profileId: string; url: string; acceptsCode: boolean }) {
  const h = useHub();
  const [code, setCode] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t('engines.linkCopied'));
    } catch {
      toast.error(t('engines.copyFailed'));
    }
  };
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (await h.attempt(() => api.sendEngineLoginCode(profileId, code.trim()))) setCode('');
  };
  return (
    <div className="grid gap-3 rounded-lg border bg-subtle p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t('engines.signInPageHelp')}</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void copy()}>
            <Copy />
            {t('engines.copyLink')}
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a href={url} target="_blank" rel="noreferrer">
              <ExternalLink />
              {t('engines.openBrowser')}
            </a>
          </Button>
        </div>
      </div>
      {acceptsCode && (
        <form onSubmit={(event) => void send(event)} className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Field label={t('engines.signInCode')}>
              <Input
                type="password"
                autoComplete="off"
                value={code}
                placeholder={t('engines.signInCodePlaceholder')}
                onChange={(event) => setCode(event.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" variant="outline" disabled={!code.trim()}>
            {t('engines.connect')}
          </Button>
        </form>
      )}
    </div>
  );
}
