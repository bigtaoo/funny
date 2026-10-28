import type * as PIXI from 'pixi.js-legacy';
import type { InputManager } from '../inputSystem/InputManager';
import type { Locale } from '../i18n';
import type { IapKind } from './iap';
import type { SafeAreaInsets } from '../layout/ILayout';
import type { ViewportGeometry } from '../layout/viewportGeometry';
import type { NetworkKind } from '../assets/prefetchPolicy';

/**
 * Outcome of {@link IPlatform.shareReplay}, so the caller can tell the player what happened:
 * - `native`    — handed to the OS share sheet (`navigator.share`); no extra feedback needed.
 * - `clipboard` — link copied to the clipboard; caller should confirm with a toast.
 * - `manual`    — clipboard was blocked; the platform showed the link for manual copy.
 * - `card`      — sent as an in-app card (WeChat); the host UI provides its own feedback.
 * `url` is the shareable link (absent for the WeChat card path).
 */
export interface ShareResult {
  method: 'native' | 'clipboard' | 'manual' | 'card';
  url?: string;
}

/**
 * Options for {@link IPlatform.openTextInput} (ASSET_PACKAGING §4.3/§4.4 item 1) — every scene that
 * needs free-text entry used to build its own hidden `<input>` directly, which works in the WeChat
 * dev-tools simulator (it has a `document`) but throws on a real device (it doesn't). This is the
 * single capability both platforms implement instead: Web/CrazyGames keep the hidden-`<input>`
 * trick (now centralized in `platform/web/domTextInput.ts`), WeChat drives its native
 * `wx.showKeyboard` keyboard.
 */
export interface TextInputOptions {
  /** Initial text shown in the field. */
  value: string;
  /** Character cap — enforced by the host `<input>` on web, requested from the host keyboard on WeChat. */
  maxLength: number;
  /** Masks entry as a web/CrazyGames `<input type=password>`. WeChat's system keyboard has no masked
   *  mode — ignored there (characters show in plain text); today only LoginScene's password fields
   *  pass this, and WeChat never routes to LoginScene (wx.login replaces it), so this is a latent gap
   *  rather than a live one — noted in ASSET_PACKAGING §4.4. */
  password?: boolean;
  /** Confirm-button label hint. Web/CrazyGames: the `enterkeyhint` attribute (mobile soft-keyboard
   *  label). WeChat: `wx.showKeyboard`'s `confirmType`. Purely cosmetic; default 'done'. */
  confirmType?: 'done' | 'next' | 'search' | 'go' | 'send';
  /** Fired on every keystroke with the field's current full value (mirrors the old `<input>` 'input'
   *  event). To filter/clip as the user types (e.g. an org-name width cap), call
   *  {@link ITextInput.setValue} with the corrected value from inside this callback. */
  onInput(value: string): void;
  /**
   * Fired when the platform's confirm affordance is used — Enter on web/CrazyGames, the system
   * keyboard's Confirm button on WeChat. Never auto-closes the field on either platform (matching a
   * plain `<input>`, which doesn't blur on Enter by itself) — call {@link ITextInput.close} from
   * here if this field should close on confirm; omit entirely for fields that don't act on Enter
   * (e.g. AuctionScene's buyer-id field).
   */
  onConfirm?(value: string): void;
  /**
   * Fired exactly once when the field is done — however that happens: the user tapped/typed away
   * (web 'blur' / WeChat's keyboard-dismiss), or the caller called {@link ITextInput.close}. This is
   * the single place to clean up scene state (matches the old hidden-`<input>` 'blur' handler every
   * call site had).
   */
  onComplete(): void;
}

/** Handle returned by {@link IPlatform.openTextInput}. */
export interface ITextInput {
  /** Overwrite the field's current value without treating it as a fresh user edit (does not itself
   *  invoke onInput) — for filtering/clipping mid-keystroke or clearing after a successful submit. */
  setValue(value: string): void;
  /** Dismiss the field now. Always invokes onComplete exactly once; a no-op if already closed. */
  close(): void;
}

/**
 * IPlatform — abstraction layer for platform-specific capabilities.
 * Implemented per-platform: WebPlatform, WechatPlatform, CrazyGamesPlatform, …
 */
export interface IPlatform {
  /** Returns the canvas element Pixi.js should render into */
  getCanvas(): HTMLCanvasElement;

  /** Screen dimensions in CSS pixels */
  getScreenSize(): { width: number; height: number };

  /**
   * Safe-area insets in CSS px (notch / Dynamic Island / home indicator / rounded
   * corners). Optional — platforms without insets (or that letterbox) may omit it;
   * the layout treats a missing value as all-zero. Web reads env(safe-area-inset-*).
   */
  getSafeAreaInsets?(): SafeAreaInsets;

  /**
   * Subscribe to safe-area inset changes; returns an unsubscribe. Optional — a platform that omits
   * it keeps the old poll-on-resize behaviour (`ViewportResizer` re-reads insets on every
   * `window.resize` regardless), so this only ADDS the cases a resize event cannot cover: WebKit
   * settling `viewport-fit=cover` after first paint, an inset arriving at the end of a rotation
   * animation, a status bar appearing over an in-progress call.
   *
   * Implemented by Web (a `ResizeObserver` on env()-sized probes, `platform/web/safeAreaProbe.ts`).
   * WeChat and CrazyGames run inside a host that letterboxes/reports no insets at all, and both are
   * no-ops there by omission — see the note at each `getSafeAreaInsets` gap.
   *
   * The callback must be safe to call at any time after subscribe, including synchronously never.
   */
  onSafeAreaInsetsChanged?(cb: (insets: SafeAreaInsets) => void): () => void;

  /**
   * Raw viewport geometry for the on-device diagnostic readout (boot log + the settings-screen
   * line). Optional: everything in it is DOM (`window.inner*`, `screen`, `visualViewport`), so only
   * the web/native-shell platform can answer, and the shared code that consumes it
   * (`layout/viewportGeometry.ts`) stays free of host APIs.
   *
   * Why it exists at all: the iPhone-13 portrait safe-area bug was mis-diagnosed twice from
   * arithmetic, because desktop Chrome reports zero insets and cannot reproduce any of it. See
   * viewportGeometry.ts's header.
   */
  getViewportGeometry?(): ViewportGeometry;

  /**
   * Physical pixel ratio for the display.
   * Web: window.devicePixelRatio
   * WeChat: always 1 (canvas is already at physical resolution)
   */
  devicePixelRatio: number;

  /** Persistent key-value storage */
  storage: IStorage;

  /**
   * Current link type, used only to decide whether to run the speculative L1 prefetch
   * (ASSET_PACKAGING §14). Optional: platforms that don't implement it fall back to
   * `prefetchPolicy.navigatorNetworkKind` (the Chromium-only Network Information API), which is
   * what web/CrazyGames/mobile want anyway. WeChat overrides it because `navigator.connection`
   * does not exist in that runtime while `wx.getNetworkType` does.
   *
   * Must never reject — an unanswerable probe resolves `'unknown'`, i.e. "treat as a normal link".
   */
  getNetworkKind?(): Promise<NetworkKind>;

  /**
   * Raw system language tag, e.g. "zh-CN" / "en-US".
   * Web: navigator.language
   * WeChat: wx.getSystemInfoSync().language
   * Used by i18n to pick the default locale (player choice overrides it).
   */
  getLanguage(): string;

  /**
   * Locales this platform ships translations for.
   * Web / CrazyGames: ['zh', 'en', 'de']
   * WeChat: ['zh'] — the mini-game only needs Chinese.
   * i18n clamps the active locale to this set.
   */
  readonly supportedLocales: readonly Locale[];

  /**
   * Called once after the PIXI Application is created.
   * Creates the platform-specific input adapter and wires it to the InputManager.
   *
   * Web / CrazyGames: creates WebAdapter (canvas pointer events).
   * WeChat: creates WechatAdapter (wx.onTouch* events).
   *
   * The `toDesign` function converts screen CSS-pixel coords to design-space coords.
   */
  setupInput(
    app: PIXI.Application,
    input: InputManager,
    toDesign: (sx: number, sy: number) => { x: number; y: number },
  ): void;

  /** Called after Pixi app is created — platform may set up orientation lock etc. */
  onAppReady(): void;

  /**
   * Open a single-line text-entry surface (see {@link TextInputOptions}). Only one field is ever
   * open at a time in this app — opening a new one while another is still open closes the previous
   * one first (its onComplete fires), the same way focusing a new `<input>` steals focus from (and
   * blurs) whatever had it.
   */
  openTextInput(opts: TextInputOptions): ITextInput;

  // ── SDK lifecycle (ads, analytics) ──────────────────────────────────────────

  /** Called once after assets load — signals the platform that loading is done. */
  onLoadingComplete(): Promise<void>;

  /** Called when a gameplay session begins (match starts). */
  onGameplayStart(): void;

  /** Called when a gameplay session ends (game over / back to lobby). */
  onGameplayStop(): void;

  /**
   * Show a platform mid-game ad. Resolves when the ad finishes or is skipped.
   * No-op on platforms that don't support ads.
   */
  showMidgameAd(): Promise<void>;

  /**
   * The portal only allows an interstitial in direct response to a player's button press (Y8:
   * "Play / Next / Retry / Continue" in single-player; no ad right after death or a level clear).
   * When true, the match-end ad moves from "before the result screen appears" to "when the player
   * taps the result screen's play-again/continue button" (app/nav/result.ts). Absent: the old timing.
   */
  readonly interstitialOnTap?: boolean;

  /**
   * The build can never reach our server (Playgama, design/game/WEB_PORTALS.md §11): no login, no
   * cloud, no PvP. Offline mode normally greys the online entries and offers a "log in" path; here
   * that path is a dead end, so the lobby and settings leave those entries out altogether.
   */
  readonly offlineOnly?: boolean;

  /**
   * Whether this platform has a real rewarded-ad integration right now (checked synchronously,
   * before ever calling {@link showRewardedAd}). The DailyScene "Ads" tab is hidden entirely when
   * this is false — no mock/placeholder ad is ever shown to a real player. CrazyGames is always
   * true (its own SDK); WeChat is true only once ops has configured a real ad unit id; the
   * Capacitor iOS shell is true once the native AdMob bridge (`window.NWAds`) is present; plain web
   * (no native bridge) is false until Google's Ad Placement API is wired up (IAP_CREDENTIALS.md §2.1).
   */
  hasRewardedAd(): boolean;

  /**
   * Whether a rewarded ad may also refill PvE stamina (level prep, `POST /pve/stamina/ad`). Only
   * `CrazyGamesPlatform` sets it (CRAZYGAMES_LAUNCH §4) — elsewhere, including the iOS shell's
   * AdMob, stamina stays coin-only, and the server refuses every other `x-nw-platform` too.
   */
  readonly staminaRewardedAd?: boolean;

  /**
   * Campaign levels cost no stamina (ONBOARDING_DESIGN §17.5). The web-portal platforms set it; the
   * server skips the deduction for the same `x-nw-platform` (`PVE_STAMINA_FREE_CLIENT_PLATFORMS`).
   */
  readonly freePveStamina?: boolean;

  /**
   * Show a rewarded video ad for the DailyScene "Ads" tab (ECONOMY_NUMBERS §6.2). Only ever called
   * when {@link hasRewardedAd} is true. `accountId` is forwarded to platforms whose SSV callback
   * needs it explicitly (AdMob's `customRewardText` — WeChat's SSV already identifies the account
   * via openid, CrazyGames does no SSV at all, so both ignore it). Resolves with the ad token +
   * platform id to submit to `POST /ads/reward`, or `null` if the ad failed to load or the player
   * closed it before completion (no reward either way — the caller shows an error, never retries
   * automatically).
   *
   * `platform` matches the server's `verifyAdPlatformToken` switch (`ads.ts`): 'dev' skips
   * signature verification (used where the platform has no client-side signing key, e.g.
   * CrazyGames — it rewards ad completion itself), 'admob_client' / 'wechat_client' are verified
   * against the configured HMAC key.
   */
  showRewardedAd(accountId: string): Promise<{ adToken: string; platform: string } | null>;

  /**
   * Anonymous-account credential the client trades to the server for a JWT
   * + accountId (S0-4). Server-side: /auth/wx (code→openid), /auth/device, or /auth/crazygames.
   *
   * Web: a device UUID persisted in storage (stable per device).
   * WeChat: a fresh `wx.login` code each call (short-lived, server exchanges it).
   * CrazyGames: `kind:'crazygames'` (a portal session token) when the player is already signed into
   *   the CrazyGames portal — checked silently, never prompts — else falls back to `kind:'device'`,
   *   same as Web. Unlike the other two platforms this one does NOT return the same kind every call:
   *   it can flip from 'device' to 'crazygames' the moment the player signs in (see
   *   {@link IPlatform.signInWithCrazyGames}), which is the point — RETENTION_LAUNCH_PLAN.md §1.1.
   */
  getAuthCredential(): Promise<AuthCredential>;

  /**
   * Explicit CrazyGames sign-in: shows the portal's own login/register popup, then resolves to the
   * resulting credential (or `null` if unavailable/cancelled). Optional — only `CrazyGamesPlatform`
   * implements it; other platforms have no portal account system to sign into, and LoginScene only
   * offers the button when this method is present (RETENTION_LAUNCH_PLAN.md §3.1).
   */
  signInWithCrazyGames?(): Promise<AuthCredential | null>;

  /**
   * True when the build has no in-game login screen at all: identity is always resolved silently
   * from {@link getAuthCredential} (portal session when there is one, else an anonymous device
   * account), and the resulting token is persisted as the account session, so every "logged in"
   * gate treats the guest as a real account. Login, logout and account deletion are never offered.
   * Only `CrazyGamesPlatform` sets it — the portal requires guests to land in gameplay by default
   * and forbids every login option other than its own (design/game/CRAZYGAMES_LAUNCH.md §2).
   */
  readonly silentAccountOnly?: boolean;

  /**
   * True when the build must land new players in gameplay with no blocking entry screen
   * (COMPLIANCE_GLOBAL §3.3 "CrazyGames"): no age gate (the portal is 13+, our own minimum), no
   * terms/consent wall. The Terms of Use / Privacy Policy become a non-blocking notice, and the
   * analytics question — where one has to be asked at all (`needsConsentChoice()`) — becomes a
   * non-blocking prompt; see `createAppCore.gateConsent` / `offerEntryNotice`. An account already
   * recorded as underage still gets the 'blocked' dead end.
   *
   * Only `CrazyGamesPlatform` sets it: the portal's gameplay requirement is "land users in gameplay
   * immediately, at most 1 click", and its own technical requirements recommend "a simple notice
   * rather than a pop-up blocking the user" for a game's own terms/privacy policy.
   */
  readonly entryNoticeOnly?: boolean;

  /**
   * The server refused the portal credential {@link getAuthCredential} handed out (SSO not
   * configured, a key rotation, a bad token): hand out the anonymous device credential for the rest
   * of the session instead. Returns true when there was a portal credential to give up — i.e. a
   * retry is worth making. Only `CrazyGamesPlatform` implements it; on a silentAccountOnly platform
   * a player the portal vouches for must not end up with no account at all.
   */
  declinePortalIdentity?(): boolean;

  /**
   * Subscribe to the player signing into the portal account mid-session (CrazyGames: the SDK auth
   * listener). The caller re-resolves identity, which binds the portal account to the current guest
   * (progress kept). Signing out needs no hook: the portal reloads the page. Only `CrazyGamesPlatform`.
   */
  onPortalSignIn?(cb: () => void): void;

  /**
   * Whether this build draws portal profile pictures (`url:` avatar ids, render/avatar.ts). True only
   * where the platform's rules require them (CrazyGames); elsewhere such an avatar shows the letter
   * initial, so every other platform renders exactly as before.
   */
  readonly remoteAvatars?: boolean;

  /**
   * Friend rooms hosted by the platform's own multiplayer UI (invite links, "join" buttons, room
   * presence). Only `CrazyGamesPlatform` has one; elsewhere a room is shared by its code alone.
   */
  readonly rooms?: PlatformRooms;

  /**
   * Follow the platform's "chat off" setting: called once with the current value, then on every
   * change. While true every player-to-player chat surface is hidden (world, family, sect, DMs).
   * Only `CrazyGamesPlatform` (`game.settings.disableChat`); without it chat is always on.
   */
  watchChatDisabled?(cb: (disabled: boolean) => void): void;

  /**
   * Open a binary WebSocket to the gameserver (S1-6). Platform abstracts the
   * underlying transport (browser `WebSocket` vs `wx.connectSocket`); reconnect
   * and protocol live in `NetClient`. Returns immediately; events arrive via
   * `handlers`. Binary frames are protobuf `Envelope` (transport.proto).
   *
   * Web / CrazyGames: global `WebSocket` (binaryType=arraybuffer).
   * WeChat: `wx.connectSocket` SocketTask.
   */
  connectSocket(url: string, handlers: SocketHandlers): IGameSocket;

  // ── In-app coin recharge (COMMERCIAL_DESIGN §IAP client) ────────────────────

  /**
   * Which store this build routes coin-tier recharges to, or null when in-app recharge
   * is unavailable here (WeChat / CrazyGames — their own channels are TODO). The app only
   * shows the shop's "Coins" tab when this is non-null.
   * - Web: 'paddle', unless a native billing bridge (`window.NWBilling`) is injected by the
   *   Capacitor shell → 'apple' / 'google'.
   */
  iapKind(): IapKind | null;

  /**
   * Open the Paddle.js checkout overlay for a server-created transaction and resolve when it
   * closes (payment complete OR user-dismissed — the returned flag distinguishes them). Coins
   * are credited asynchronously by the Paddle webhook, so the caller refreshes SaveData after a
   * completed checkout. Only meaningful when iapKind() === 'paddle'; rejects on load/config error.
   */
  openPaddleCheckout(transactionId: string, clientToken: string): Promise<{ completed: boolean }>;

  /**
   * Run the native store purchase for a coin tier (or a non-coin product key) via the injected
   * bridge and return the value to verify with (POST /iap/verify): a store receipt on Google and on
   * pre-StoreKit-2 iOS binaries, a bare Apple transaction id on current ones — the server accepts
   * either. Only meaningful when iapKind() is 'apple' / 'google'; rejects on cancel / failure /
   * missing bridge.
   *
   * `appAccountToken` (iOS) is the UUID /bootstrap allocated for this account; attaching it is what
   * lets Apple name the owner on later notifications about this purchase (IOS_RELEASE.md §6). Every
   * other platform ignores it, and so does an older iOS binary — callers pass it unconditionally.
   */
  nativeIapPurchase(tierId: string, appAccountToken?: string): Promise<{ receipt: string }>;

  // ── Out-of-game replay sharing (REPLAY_SHARE_DESIGN §4) ─────────────────────

  /**
   * Share a state-stream replay (REPLAY_SHARE_DESIGN §4.1/§4.3). Platform branches:
   * - Web / CrazyGames: builds a share link `…?r=<shareCode>`, uses `navigator.share`,
   *   falls back to clipboard copy if unavailable.
   * - WeChat: `wx.shareAppMessage({ query: 'r=<shareCode>' })` sends it as a game card
   *   in chat (no external link).
   *
   * Resolves with a {@link ShareResult} describing how the link was surfaced so the caller can
   * give the player feedback (e.g. a "link copied" toast). Rejects only on upstream failure
   * (the share code is minted before this is called); the platform never rejects on a missing
   * native-share API — it falls back to clipboard, then to a manual prompt.
   */
  shareReplay(shareCode: string, title: string): Promise<ShareResult>;

  /**
   * Read the replay share code from launch parameters (REPLAY_SHARE_DESIGN §4.1).
   * If present, the app skips login at startup and navigates directly to the dumb player.
   * - Web / CrazyGames: URL `?r=<shareCode>`.
   * - WeChat: `wx.getLaunchOptionsSync().query.r`.
   * Returns null if absent.
   */
  getLaunchShareCode(): string | null;

  /**
   * Raw recruiting-link tag from the launch URL (`?src=`, else `?utm_source=`; ANALYTICS_DESIGN §3.6j).
   * Web builds only (web and the web-portal / own-domain guest builds); platforms without a launch URL
   * the owner controls leave it unimplemented. Unvalidated: platform/acquisitionSource.ts normalises it.
   */
  getLaunchSource?(): string | null;
}

/** gameserver WS event callbacks (provided by NetClient, triggered by the platform socket). */
/** What a launch asked the friend-room flow to do: join the room an invite named, or open a new one. */
export type RoomIntent = { kind: 'join'; code: string } | { kind: 'create' };

/** See {@link IPlatform.rooms}. Every method is a best-effort notification; none of them throws. */
export interface PlatformRooms {
  /** A platform link that opens the game and joins room `code`; null when there is none. */
  inviteLink(code: string): string | null;
  /** The player sits in room `code`; `joinable` while it has a free seat and has not started. */
  update(code: string, joinable: boolean): void;
  /** The player is in no room any more. */
  left(): void;
  /** The launch's own request (an invite link, or the platform's "play with friends"). Read once. */
  launchIntent(): RoomIntent | null;
  /** The player accepted an invite while the game was already running. */
  onJoinRequest(cb: (code: string) => void): void;
}

export interface SocketHandlers {
  onOpen(): void;
  onMessage(data: Uint8Array): void;
  onClose(code: number, reason: string): void;
  onError(err: unknown): void;
}

/** Platform-agnostic binary socket handle. */
export interface IGameSocket {
  send(data: Uint8Array): void;
  close(): void;
}

/** Anonymous identity proof (S0-4). See IPlatform.getAuthCredential. */
export type AuthCredential =
  | { kind: 'device'; deviceId: string }
  | { kind: 'wx'; code: string }
  /** CrazyGames portal session token (RETENTION_LAUNCH_PLAN.md §1.1/§3.1) — a signed JWT from
   *  `SDK.user.getUserToken()`, verified server-side against CrazyGames' own public key. */
  | { kind: 'crazygames'; token: string };

export interface IStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
