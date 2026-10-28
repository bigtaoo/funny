// Entry / authentication / settings navigation (SA-3, C5-b). Extracted from createAppCore.
import * as analytics from '../../analytics';
import { ApiError, type AuthResult } from '../../net/ApiClient';
import type { AuthOutcome } from '../../scenes/LoginScene';
import type { RenameOutcome } from '../../scenes/SettingsScene';
import { t, type TranslationKey } from '../../i18n';
import { showToastMessage } from '../../net/log';
import { resetBlockedPlayers } from '../../ui/moderation';
import type { AppCtx, Nav } from '../appCtx';
import {
  TOKEN_KEY, PLAYER_NAME_KEY, PLAYER_PUBLIC_ID_KEY, PLAYER_AVATAR_KEY, RENAME_COST,
  FREE_RENAME_KEY, GDPR_CONSENT_FLAG, PLATFORM_AVATAR_KEY, NAME_LOCKED_KEY,
} from '../appConstants';

/**
 * How long the "session expired" toast is left on screen before forceLogout actually navigates.
 * Without the pause the login screen replaces the toast almost immediately and the player never
 * finds out why the app moved; the landing view's own notice line then repeats it in place.
 */
const FORCED_LOGOUT_TOAST_MS = 1500;

export function createAuthNav(ctx: AppCtx): Pick<Nav, 'goIntro' | 'goLogin' | 'doLogout' | 'forceLogout' | 'resolveEntry' | 'goSettings'> {
  const { api, saveManager, platform, views, state, nav, playerName, avatarId, applyGatewayUrl, featureFlags, getNetSession } = ctx;

  /**
   * Gate 1 of 3 for forceLogout — one-shot latch. A single lobby screen fires half a dozen
   * concurrent requests, so an expired token produces a *burst* of 401s, not one; without the latch
   * every one of them would start its own toast + teardown. Re-armed only by a successful login
   * (doAuth), which is also what keeps the burst suppressed for the whole teardown that follows.
   */
  let sessionExpiredHandled = false;
  /**
   * Gate 2 of 3 — teardown window. `saveManager.resetForLogout()` deliberately makes a best-effort
   * flush with the departing token (see doLogout below), which against an expired token is itself
   * guaranteed to 401. Feeding that back into forceLogout would be self-recursive. Independent of
   * the latch on purpose: the latch's release policy is about logins, and relying on it (or on
   * TOKEN_KEY having already been cleared by then) to also cover teardown makes this correctness
   * property hostage to statement ordering elsewhere in doLogout.
   */
  let tearingDown = false;

  /**
   * Login-reconnect-prompt: if SaveManager just picked up an activeMatch from GET /save, show the
   * "resume your match?" dialog. `afterDecline` restores whatever screen the caller was on before this
   * ran (a no-op for doAuth, which hasn't navigated yet; nav.goLobby() for the entry paths that already
   * did). Returns true if the prompt was shown (caller should skip its own navigation).
   */
  function offerResume(afterDecline: () => void): boolean {
    const m = saveManager.consumeActiveMatch();
    if (!m) return false;
    views.showReconnectPrompt({
      onReconnect: () => {
        const session = getNetSession();
        if (!session) { afterDecline(); return; }
        // onFailed: the cached room is actually gone (e.g. gameserver restarted mid-match) —
        // NetClient has already given up retrying (fatal close code), so bail to the lobby
        // instead of leaving the player parked on this dialog forever.
        session.rejoinMatch(m.gameUrl, m.ticket, () => {
          showToastMessage(t('reconnect.gone'));
          afterDecline();
        });
      },
      onDecline: afterDecline,
    });
    return true;
  }

  /**
   * The full story, on demand (settings "Replay story") — the only place the opening story is shown
   * (ONBOARDING_DESIGN §16).
   */
  function goIntro(onDone: () => void): void {
    state.inLobby = false;
    analytics.track('screen_view', { scene: 'IntroScene' });
    views.showIntro({ onFinish() { onDone(); } });
  }

  function goSettings(): void {
    state.inLobby = false;
    analytics.track('screen_view', { scene: 'SettingsScene' });
    const pvp = saveManager.get().pvp;
    const loggedIn = !state.offlineMode && !!platform.storage.getItem(TOKEN_KEY);
    // A portal-owned name (CrazyGames username) cannot be renamed; the server refuses it too.
    const nameLocked = platform.storage.getItem(NAME_LOCKED_KEY) === '1';
    const canRename = !state.offlineMode && !!api && loggedIn && !nameLocked;
    // A portal picture outranks the in-game avatar, so there is nothing to pick.
    const portalAvatar = !!platform.storage.getItem(PLATFORM_AVATAR_KEY);
    // No login screen to log into or to land on afterwards (IPlatform.silentAccountOnly).
    const accountSwitchable = !platform.silentAccountOnly;
    // A guest on a portal with its own accounts may sign into it (never as the main path, never
    // prompted unasked — CrazyGames account-integration rules) so their progress follows them.
    const canLinkPortal = !accountSwitchable && loggedIn && !nameLocked && !!platform.signInWithCrazyGames;
    views.showSettings({
      openTextInput: (opts) => platform.openTextInput(opts),
      onBack() { nav.goLobby(); },
      playerName: playerName(),
      avatarId: avatarId(),
      ...(portalAvatar ? {} : { onSetAvatar: (id: string) => {
        // PLAYER_AVATAR_KEY is the pure-offline-mode fallback (avatarId() in createAppCore.ts falls
        // back to it when there's no account/equipped.avatar at all) — kept even though the real,
        // server-authoritative avatar now goes through equipAvatar (PUT /avatar/equip, ownership-
        // validated) rather than the old generic PUT /save sync.
        platform.storage.setItem(PLAYER_AVATAR_KEY, id);
        saveManager.equipAvatar(id);
      } }),
      ownedTitles: saveManager.get().titles ?? [],
      ownedSkins: saveManager.get().inventory.skins,
      // Current-inventory fallback for hero unlocks: the everOwned ledger was introduced after
      // these accounts already owned heroes, and was never backfilled, so a pre-existing roster
      // must still unlock its avatars via what's held right now.
      ownedHeroes: Object.values(saveManager.get().cardInv).map((c) => c.defId),
      everOwned: saveManager.get().everOwned,
      ...(platform.storage.getItem(PLAYER_PUBLIC_ID_KEY)
        ? { publicId: platform.storage.getItem(PLAYER_PUBLIC_ID_KEY)! }
        : {}),
      pvp: { rank: pvp.rank, elo: pvp.elo },
      offline: state.offlineMode,
      ...(accountSwitchable ? { onLogin: () => goLogin() } : {}),
      ...(canLinkPortal ? { onLinkPortalAccount: () => { void linkPortalAccount(); } } : {}),
      onLogout: loggedIn && accountSwitchable ? () => doLogout() : undefined,
      ...(canRename
        ? {
            renameCost: RENAME_COST,
            freeRename: platform.storage.getItem(FREE_RENAME_KEY) === '1',
            getCoins: () => saveManager.get().wallet.coins,
            onSaveChanged: (listener: () => void) => saveManager.subscribe(listener),
            onRename: doRename,
          }
        : {}),
      // Account deletion (C5-b): only available when logged in online (no account to delete when offline).
      // Not on a silent-account platform: the next launch would silently re-authenticate the same
      // device / portal identity, which restores the account inside its 7-day grace period.
      ...(loggedIn && !!api && accountSwitchable ? { onDeleteAccount: doDeleteAccount } : {}),
      // Replay tutorial (ONBOARDING_DESIGN §3.4): directly re-runs the dedicated tutorial level (never fails, can be skipped again).
      onReplayTutorial: () => nav.goTutorial(),
      // Replay story (ONBOARDING_DESIGN §11.7): the full intro no longer plays on first launch,
      // so this is where it lives. Returns here, to settings — where the player asked for it.
      onReplayStory: () => goIntro(() => goSettings()),
      // Analytics consent, withdrawable and re-grantable (COMPLIANCE_GLOBAL §3.3). Same three
      // writes the consent gate makes, minus the `gdpr_consent` event: re-granting here is not a
      // first-launch conversion and would distort the funnel's consent count (ANALYTICS §3.6c).
      // Withdrawing here likewise does not tick `countDeclinedLaunch()`: this launch already emitted
      // `session_start` and is counted under `Sessions`, so marking it a refused launch too would
      // subtract it from the funnel twice. Their *next* launch ticks it, from the gate.
      // Not on an offline-only build (IPlatform.offlineOnly): our pipeline sends nothing there and
      // the portal runs its own consent, so a switch promising "nothing is reported" would be false.
      ...(platform.offlineOnly
        ? {}
        : {
            getAnalyticsConsent: () => saveManager.getFlag(GDPR_CONSENT_FLAG) === true,
            onSetAnalyticsConsent: (granted: boolean) => {
              saveManager.setFlag(GDPR_CONSENT_FLAG, granted);
              analytics.setConsent(granted);
              if (api) void api.recordGdprConsent(granted).catch(() => { /* best-effort; flag still syncs via SaveManager */ });
            },
          }),
      // Safe-area diagnostics (layout/viewportGeometry.ts): the only place a player on a device we
      // do not hold can read back the numbers the layout was built from.
      getViewportGeometry: () => platform.getViewportGeometry?.(),
    });
  }

  /**
   * Delete account (C5-b, Apple 5.1.1(v)): call the soft-delete endpoint → clear the local
   * token / display name / public id → return to the login screen. (Accounts can be recovered
   * within a 7-day grace period by logging in again; the confirmation dialog explains this.)
   * On failure, return ok:false so the settings screen can show a toast.
   */
  async function doDeleteAccount(): Promise<{ ok: boolean }> {
    if (!api) return { ok: false };
    try {
      await api.deleteAccount();
      resetBlockedPlayers();
      analytics.track('account_delete', {});
      platform.storage.removeItem(TOKEN_KEY);
      platform.storage.removeItem(PLAYER_NAME_KEY);
      platform.storage.removeItem(PLAYER_PUBLIC_ID_KEY);
      api.setToken(null);
      goLogin();
      return { ok: true };
    } catch (e) {
      console.error('[account] delete failed', e);
      return { ok: false };
    }
  }

  async function doRename(name: string): Promise<RenameOutcome> {
    if (!api) return { ok: false, key: 'settings.renameFail' };
    try {
      const { save, displayName, freeRename } = await api.rename(name);
      saveManager.adoptServer(save);
      platform.storage.setItem(PLAYER_NAME_KEY, displayName);
      // Free rename is consumed on first success; server returns freeRename:false so the button reverts to the paid state.
      if (freeRename !== undefined) platform.storage.setItem(FREE_RENAME_KEY, freeRename ? '1' : '0');
      return { ok: true, name: displayName };
    } catch (e) {
      console.error('[rename] failed', e);
      return {
        ok: false,
        key: e instanceof ApiError && e.code === 'INSUFFICIENT_FUNDS'
          ? 'settings.renameInsufficient' : 'settings.renameFail',
      };
    }
  }

  function goLogin(opts?: { notice?: TranslationKey }): void {
    // Every "needs an account" bounce (world map, auction, forced logout after a dead token) lands
    // here. Without a login screen the only way to get an account is the silent one, so retry it.
    if (platform.silentAccountOnly) { void resolveEntry(); return; }
    state.inLobby = false;
    analytics.track('screen_view', { scene: 'LoginScene' });
    views.showLogin({
      openTextInput: (o) => platform.openTextInput(o),
      ...(opts?.notice ? { initialNotice: opts.notice } : {}),
      onPlayOffline() { analytics.track('login_skip', {}); nav.goLobby({ offline: true }); },
      onLogin: (loginId, password) => doAuth('login', () => api!.login(loginId, password), loginId),
      onRegister: (loginId, password, displayName) =>
        doAuth('register', () => api!.register(loginId, password, displayName), displayName || loginId),
      // Only CrazyGamesPlatform implements this — LoginScene renders the button iff present,
      // so every other platform's landing view is pixel-identical to before this method existed.
      ...(platform.signInWithCrazyGames ? { onCrazyGamesSignIn: () => void doCrazyGamesSignIn() } : {}),
    });
  }

  /**
   * Explicit "Sign in with CrazyGames" (RETENTION_LAUNCH_PLAN.md §3.1): shows the portal's own
   * auth popup, then runs the SAME token-exchange path as password login/register (`doAuth`, so
   * this shares its token persistence, save adoption, and `login_submit/ok/fail{mode}` telemetry —
   * `mode:'crazygames'` is a third value alongside login/register, ANALYTICS_DESIGN §5.6).
   * `null` from the SDK (cancelled / unavailable) is not a failure — the player stays on the
   * landing view exactly as if they'd tapped nothing, no error toast, no telemetry (there was no
   * attempt to record: `showAuthPrompt`'s own `userCancelled` is swallowed inside
   * `signInWithCrazyGames`, so we can't and shouldn't distinguish "cancelled" from "never tried").
   * A real failure (token rejected server-side) DOES need to surface — the landing view has no form
   * to attach an inline error to (unlike password login/register), so this uses the same toast
   * `forceLogout` uses rather than growing LoginScene's view state machine for one button.
   */
  async function doCrazyGamesSignIn(): Promise<void> {
    if (!platform.signInWithCrazyGames || !api) return;
    const cred = await platform.signInWithCrazyGames();
    if (!cred) return;
    const outcome = await doAuth('crazygames', () => api.auth(cred));
    if (!outcome.ok) showToastMessage(t(outcome.errorKey), 'error');
  }

  /**
   * `mode` is the analytics dimension only (ANALYTICS_DESIGN §5.6): login vs register is the first
   * hard wall a new player meets, and before 2026-09-20 LoginScene emitted nothing but a
   * `screen_view` — how many players got past it, and which error stopped the rest, was unknowable.
   *
   * Success and failure are two event NAMES rather than one event with an `ok` flag, because the
   * first-session breakdown (§9.6 `actions`) counts distinct devices per event name and knows
   * nothing about props: as one name the two would be indistinguishable in the one report where
   * the new-user cohort is already isolated.
   */
  async function doAuth(mode: 'login' | 'register' | 'crazygames', call: () => Promise<AuthResult>, name?: string): Promise<AuthOutcome> {
    analytics.track('login_submit', { mode });
    if (!api) {
      console.error('[auth] no API base configured (__NW_API_BASE__ empty) — request not sent');
      analytics.track('login_fail', { mode, error: 'no_api_base' });
      return { ok: false, errorKey: 'auth.err.network', detail: 'API base not configured' };
    }
    try {
      const res = await call();
      platform.storage.setItem(TOKEN_KEY, res.token);
      // A different account may be signing in: drop the previous one's blocked list (reloaded on its first /save).
      resetBlockedPlayers();
      applyGatewayUrl(res.gatewayUrl);
      // applyGatewayUrl only recycles the NetSession when the gateway URL string itself
      // changes; switching accounts on the same gateway leaves the old gateway WS open,
      // still authenticated (via its handshake token) as the *previous* account — so
      // rooms/ranked matches created after a login-switch would silently keep routing to
      // the old account. Force a reset here so the next getNetSession() reconnects with
      // this account's fresh token.
      state.netSession?.close();
      state.netSession = null;
      const resolvedName = res.displayName || name;
      if (resolvedName) platform.storage.setItem(PLAYER_NAME_KEY, resolvedName);
      if (res.publicId) platform.storage.setItem(PLAYER_PUBLIC_ID_KEY, res.publicId);
      // Immediately re-fetch the bootstrap after receiving publicId so targeted log capture
      // takes effect without waiting for the next 120-second polling cycle (best-effort).
      void featureFlags?.refresh();
      // Re-arm forceLogout's latch: this account's session is live again, so a *future* expiry
      // must be able to bounce the player back to the login screen (see sessionExpiredHandled).
      sessionExpiredHandled = false;
      // Snapshot flags set before this account existed (tutorial done, GDPR consent — both
      // `setFlag()` while `online()` is false, i.e. local-write-only, no server push) so they
      // can be replayed after adoptSession: the account's first-ever reconcile() takes `flags`
      // wholesale from the brand-new cloud save (`{}`, ADR-056), which would otherwise silently
      // wipe them — and since they're never re-shown once TUTORIAL_DONE_FLAG/GDPR_CONSENT_FLAG look
      // set locally, a next app restart (a fresh SaveManager reading this account's persisted
      // save) would see them false again with nothing left to re-set them.
      const preLoginFlags = { ...saveManager.get().flags };
      await saveManager.adoptSession(res.accountId);
      for (const [key, value] of Object.entries(preLoginFlags)) {
        if (value && saveManager.getFlag(key) !== true) saveManager.setFlag(key, true);
      }
      analytics.track('login_ok', { mode });
      if (!offerResume(() => nav.goLobby({ offline: false }))) nav.goLobby({ offline: false });
      return { ok: true };
    } catch (e) {
      console.error('[auth] request failed', e);
      const detail =
        e instanceof ApiError ? `${e.code}: ${e.message}` : e instanceof Error ? e.message : String(e);
      // The server's error *code*, not the translated message: the point is to tell "wrong password"
      // (a player who will retry) from "email taken" or a network failure (players who leave).
      analytics.track('login_fail', { mode, error: e instanceof ApiError ? e.code : 'network' });
      return { ok: false, errorKey: mapAuthError(e), detail };
    }
  }

  function doLogout(opts?: { notice?: TranslationKey }): void {
    platform.storage.removeItem(TOKEN_KEY);
    resetBlockedPlayers(); // the blocked list is per account (ui/moderation.ts)
    platform.storage.removeItem(PLAYER_NAME_KEY);
    platform.storage.removeItem(PLAYER_PUBLIC_ID_KEY);
    // Pre-sync-era fallback key (see avatarId()'s comment in createAppCore.ts) — not account-scoped,
    // so left uncleared it keeps showing this account's avatar under the next login too.
    platform.storage.removeItem(PLAYER_AVATAR_KEY);
    // Otherwise this account's equipped avatar/title/flags survive in saveManager's in-memory save
    // and reconcile() merges them into whichever account logs in next (see clearSyncedLocalSections' doc).
    saveManager.clearSyncedLocalSections();
    // Full reset (2026-07-29): wipes wallet/progress/cardInv/... + offline pending-clear/stamina queues too,
    // not just equipped/flags — otherwise the departing account's meta progress can leak into pure offline
    // play before the next login, and its offline-queued settlements could get flushed under the NEXT
    // account's token (see resetForLogout's doc). Must run (and attempt its best-effort flush) BEFORE
    // api.setToken(null) below, while the departing account's token is still valid — hence deferring the
    // token clear to .finally() rather than calling it inline like the rest of this function.
    tearingDown = true;
    void saveManager.resetForLogout().finally(() => { tearingDown = false; api?.setToken(null); });
    // Tear down any live gateway connection too — otherwise it keeps sitting there
    // authenticated as the account we just logged out of (see doAuth's reset for why).
    state.netSession?.close();
    state.netSession = null;
    goLogin(opts);
  }

  /**
   * The token is dead and sliding renewal could not save it (over a month away, a rotated signing
   * key, or a deleted account) — hand the player back to the login screen instead of leaving them
   * in a lobby where every request 401s (the 2026-09-10 iPhone report: one toast, no navigation).
   * Registered as net/log.ts's session-expired sink by app.ts, so it covers REST 401s from
   * metaserver/worldsvc/socialsvc/auctionsvc and the gateway's 4401 handshake rejection alike —
   * including mid-match, where the gateway cannot hold a connection with that token either, so
   * staying put would only freeze.
   */
  function forceLogout(): void {
    if (sessionExpiredHandled) return;               // gate 1: the 401 burst from one screen
    if (tearingDown) return;                         // gate 2: doLogout's own best-effort flush
    // Gate 3: this is not an expiry. Offline mode never had a session, and a guest / anonymous
    // device player has no persisted token to lose — throwing either of them at the login screen
    // over a 401 would be a brand-new bug rather than a fix.
    if (state.offlineMode) return;
    if (!platform.storage.getItem(TOKEN_KEY)) return;
    sessionExpiredHandled = true;
    // Nothing to ask the player: silent re-entry mints a fresh token for the same device / portal
    // identity, so "please log in again" would be untrue. Not via doLogout: its save wipe is for a
    // change of account, and its deferred api.setToken(null) would race the new token.
    if (platform.silentAccountOnly) {
      platform.storage.removeItem(TOKEN_KEY);
      state.netSession?.close();
      state.netSession = null;
      void resolveEntry();
      return;
    }
    showToastMessage(t('common.err.unauthorized'), 'error');
    // Let the toast be read before the scene swap; the login screen then repeats the reason in its
    // own notice line, so the message survives even if the toast was missed.
    setTimeout(() => doLogout({ notice: 'auth.err.sessionExpired' }), FORCED_LOGOUT_TOAST_MS);
  }

  async function resolveEntry(): Promise<void> {
    let cred: { kind: string } | null = null;
    try { cred = await platform.getAuthCredential(); } catch { cred = null; }
    // wx: always a fresh login code, silently exchanged (WeChat has no LoginScene at all).
    // crazygames: ONLY when the player is already signed into the CrazyGames portal — see
    // CrazyGamesPlatform.getAuthCredential's doc. A CrazyGames player who is NOT signed in gets
    // `kind:'device'` back here and falls through to the token-check / goLogin() path below,
    // completely unchanged — this branch adds a zero-friction bootstrap on top of the existing
    // flow, it does not replace the login gate for anyone (RETENTION_LAUNCH_PLAN.md §0 decision 2:
    // moving the gate itself is gated on Phase 2 data, not done here).
    if (platform.silentAccountOnly) {
      if (!api) { nav.goLobby({ offline: true }); return; }
      enterSilently(true);
      return;
    }
    if (cred?.kind === 'wx' || cred?.kind === 'crazygames') {
      enterSilently(false);
      return;
    }
    if (!api) { nav.goLobby({ offline: true }); return; }
    const token = platform.storage.getItem(TOKEN_KEY);
    if (token) {
      api.setToken(token);
      void saveManager
        .adoptSession(saveManager.get().accountId)
        .then(() => offerResume(() => nav.goLobby({ offline: false })));
      nav.goLobby({ offline: false });
      return;
    }
    goLogin();
  }

  /**
   * Silent entry: the lobby shows immediately (no network wait); if the bootstrap pull later turns
   * up an activeMatch, the resume prompt pops in over the lobby (same "arrives late" pattern as
   * onProfile's `if (state.inLobby) nav.goLobby()` refresh).
   *
   * `persist` (silentAccountOnly platforms): the bootstrap token is stored as the account session.
   * Every "logged in" gate in the app reads TOKEN_KEY, so without this a CrazyGames player got an
   * online account and a lobby that treated them as offline — no mail, daily, leaderboard or
   * ranked, and a bounce to the login screen from the world map. WeChat keeps its token in memory
   * only (the NetSession.freshToken self-heal path depends on that), so it passes false.
   */
  function enterSilently(persist: boolean): void {
    if (persist) watchPortalSignIn();
    void resync(persist);
    nav.goLobby({ offline: false });
  }

  /** In flight at most once: the portal's auth listener and the settings button can both fire it. */
  let resyncing: Promise<boolean> | null = null;

  /** Re-resolve identity in place (no navigation) and persist the session; see {@link enterSilently}. */
  function resync(persist: boolean): Promise<boolean> {
    resyncing ??= (async () => {
      // Hand the stored session to the api first: on a portal with accounts the server uses it to
      // bind a newly signed-in portal account to this guest instead of opening a fresh one.
      const stored = persist ? platform.storage.getItem(TOKEN_KEY) : null;
      if (stored && api && !api.hasToken()) api.setToken(stored);
      let ok = await saveManager.bootstrap();
      // A portal identity the server refuses must not leave the player with no account at all
      // (SSO never configured on this deployment, a bad token): retry once as an anonymous guest.
      if (!ok && persist && platform.declinePortalIdentity?.()) ok = await saveManager.bootstrap();
      const token = persist && ok ? api?.getToken() : null;
      if (token) {
        platform.storage.setItem(TOKEN_KEY, token);
        sessionExpiredHandled = false;
        if (state.inLobby) nav.goLobby({ offline: false });
      }
      offerResume(() => nav.goLobby({ offline: false }));
      return ok;
    })().finally(() => { resyncing = null; });
    return resyncing;
  }

  let portalSignInWatched = false;

  /** Signing into the portal mid-session (its own menu, or our settings button) re-resolves identity
   *  where the player is — never a scene change mid-match. */
  function watchPortalSignIn(): void {
    if (portalSignInWatched || !platform.onPortalSignIn) return;
    portalSignInWatched = true;
    platform.onPortalSignIn(() => { void resync(true); });
  }

  /** Settings' "Sign in with CrazyGames": the portal's own prompt, then the same in-place resync. */
  async function linkPortalAccount(): Promise<void> {
    const cred = await platform.signInWithCrazyGames?.();
    if (!cred) return; // cancelled / unavailable: stay put, nothing to report
    await resync(true);
    goSettings(); // redraw: the name, avatar and this row now reflect the portal account
  }

  return { goIntro, goLogin, doLogout, forceLogout, resolveEntry, goSettings };
}

/** Map a server auth error code to a LoginScene message key (SA-3). */
export function mapAuthError(e: unknown): TranslationKey {
  const code = e instanceof ApiError ? e.code : '';
  switch (code) {
    case 'LOGIN_ID_TAKEN':      return 'auth.err.taken';
    case 'INVALID_CREDENTIALS': return 'auth.err.invalid';
    case 'WEAK_PASSWORD':       return 'auth.err.weak';
    case 'BAD_REQUEST':         return 'auth.err.loginId';
    case 'ACCOUNT_BANNED':      return 'auth.err.banned';
    // Reaching this now (2026-08-10 fix) means the 7-day grace period has actually elapsed — a login
    // attempt still within it auto-restores server-side (see restoreIfWithinGrace) and never gets here.
    case 'ACCOUNT_DELETED':     return 'auth.err.deleted';
    default:                    return 'auth.err.network';
  }
}
