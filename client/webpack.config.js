const path = require('path');
const fs = require('fs');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const webpack = require('webpack');
const CopyPlugin = require('copy-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const PreloadBootAssetsPlugin = require('./build/preloadBootAssets');

module.exports = (env, argv) => {
  const isProd = argv.mode === 'production';
  const targetPlatform = env.TARGET || 'web';
  // `wechat-e2e` is the WeChat twin of the `web-e2e` target: same runtime, same output contract
  // (single self-executing pixigame.js, globalObject=globalThis, no HtmlWebpackPlugin, assets to
  // cdn/), differing ONLY in which entry file webpack starts from. So every branch below keyed on
  // `isWechat` is about the WeChat *platform*, never about which of the two entries is building —
  // prefix match rather than equality is what keeps that true.
  const isWechat = targetPlatform.startsWith('wechat');
  // The in-package layout sweep (src/entries/wechat-layout.ts). It registers a fresh account against
  // the local Docker stack, so — unlike every other wechat target — it needs real backend addresses
  // baked in. Same call playwright.portrait.config.ts makes for the browser sweep, and for the same
  // reason: a wrong base does not fail loudly, it just fails to register and every stop three
  // minutes later reports as "gated". Defaults, not overrides — NW_* still wins.
  const isWechatLayout = targetPlatform === 'wechat-layout';
  const LOCAL_STACK = 'http://localhost:8088';
  // Native (Capacitor iOS/Android) build. The bundle runs from capacitor://localhost, so there is
  // no same-origin backend — every backend URL must be baked as an absolute production address
  // (IOS_RELEASE.md §build). Env vars still override for staging/sandbox builds.
  const isMobile = targetPlatform === 'mobile';
  // CrazyGames build. The portal hosts the uploaded bundle on *its own* domain, so "same-origin"
  // there means crazygames.com, not ours — exactly the native shell's problem with a different
  // cause, and with the same consequence if left unfixed: net/config.ts sees an empty base, returns
  // null, and the game silently degrades to offline-only (no login, no cloud save, no PvP, no SLG).
  // So this target bakes absolute addresses too. See store-assets-checklist.md §4.3.
  const isCrazyGames = targetPlatform === 'crazygames';
  // Self-test web portals (design/game/WEB_PORTALS.md): itch.io and Newgrounds host the uploaded zip
  // on their own domains exactly like CrazyGames does, so they are off-origin for the same reasons.
  // itch and Newgrounds share one entry and one template (`portal`); TARGET stays the portal's own
  // name so analytics and the server count each channel apart. `site` is the same guest build served
  // from our own play.gamestao.com (WEB_PORTALS.md §8) — a separate Worker, so it is off-origin from the
  // API too. Y8 is off-origin the same way but has its own entry and template (it loads the Y8 ads SDK,
  // WEB_PORTALS.md §10). Keep in sync with src/platform/clientPlatform.ts.
  const isWebPortal = ['itch', 'newgrounds', 'site', 'y8'].includes(targetPlatform);
  const sourceTarget = ['itch', 'newgrounds', 'site'].includes(targetPlatform) ? 'portal' : targetPlatform;
  // Y8 ids come from the game's draft on the Y8 dashboard. Unset (local dev, a build before the draft
  // exists), the SDK is never initialised and every ad call is a no-op (platform/y8/Y8Platform.ts).
  const y8AppId = process.env.NW_Y8_APP_ID || '';
  const y8GameId = process.env.NW_Y8_GAME_ID || '';
  // Playgama (WEB_PORTALS.md §11): off-origin like the portals above, but its sandbox lets no request
  // leave Playgama's own hosts, so the package ships offline-only — every backend base stays empty in
  // every mode (dev included: a localhost default would make the dev build behave unlike the upload).
  const isPlaygama = targetPlatform === 'playgama';
  // Builds uploaded by hand to a third-party portal.
  const isPortalUpload = isCrazyGames || isWebPortal || isPlaygama;
  // Targets whose shipped bundle does not run on our own origin: no service can use a relative
  // ('' = same-origin) base, and nothing that belongs to the web payment channel may travel with
  // the package. A property of the target, so it holds in either mode.
  const isOffOrigin = isMobile || isPortalUpload;
  // Build version baked into version.json and __NW_BUILD_VERSION__. CI sets NW_BUILD_VERSION for
  // web / iOS / OTA; the CrazyGames bundle is built and uploaded by hand, and the 2026-10-12 upload
  // shipped as '0.0.0' — which silences crashSentinel and tags every analytics event 0.0.0. So a
  // production CrazyGames build without the env var falls back to the short commit hash (the same
  // format client-deploy.yml uses). Never for mobile/OTA: those compare versions numerically.
  const buildVersion = (() => {
    if (process.env.NW_BUILD_VERSION) return process.env.NW_BUILD_VERSION;
    if (!(isProd && isPortalUpload)) return '0.0.0';
    try {
      return require('child_process').execSync('git rev-parse --short HEAD', { cwd: __dirname }).toString().trim() || '0.0.0';
    } catch {
      return '0.0.0';
    }
  })();
  // …but the *address baking* has one mode exception: `npm run start:crazygames` is
  // webpack-dev-server on localhost, exactly like `start:web`, and must keep the localhost dev
  // defaults below. Only the bundle actually uploaded to the portal needs absolute addresses.
  const bakesRemoteBases = isMobile || (isPortalUpload && isProd && !isPlaygama);
  const REMOTE_ORIGIN = 'https://api.gamestao.com';

  // metaserver REST base URL / gateway control-plane WS: injected as globals at build time,
  // read at runtime by net/config.ts.
  // Environment variables take priority (CI/production: NW_API_BASE=https://host/api);
  // dev defaults point to local metaserver (NW_META_PORT default 18080) + gateway
  // (NW_GW_PORT default 8086) — works out of the box for local registration and multiplayer.
  // Note: ports 8082/8083 fall inside the Windows TCP excludedportrange (WinNAT/Hyper-V dynamic
  // reservation) and will EACCES on bind, so gateway uses 8086 instead
  // (must match NW_GW_PORT / NW_GATEWAY_PUBLIC_WS_URL in dev-up.ps1).
  // If not configured in production, values are empty → net/config returns null → degrades to
  // local offline-only mode.
  const apiBase = isPlaygama ? '' : process.env.NW_API_BASE || (isWechatLayout ? `${LOCAL_STACK}/api` : '') || (bakesRemoteBases ? `${REMOTE_ORIGIN}/api` : (isProd ? '' : 'http://localhost:18080'));
  const gatewayWs = isPlaygama ? '' : process.env.NW_GATEWAY_WS || (isWechatLayout ? 'ws://localhost:8088/gw' : '') || (bakesRemoteBases ? 'wss://api.gamestao.com/gw' : (isProd ? '' : 'ws://localhost:8086/gw'));
  const worldBase = isPlaygama ? '' : process.env.NW_WORLD_BASE || (isWechatLayout ? LOCAL_STACK : '') || (bakesRemoteBases ? REMOTE_ORIGIN : (isProd ? '' : 'http://localhost:18084'));
  // Social base: web defaults to '' (same-origin, reverse-proxied). Native and CrazyGames have no
  // same-origin backend, so it must be baked absolute like the others.
  const socialBase = isPlaygama ? '' : process.env.NW_SOCIAL_BASE || (isWechatLayout ? LOCAL_STACK : '') || (bakesRemoteBases ? REMOTE_ORIGIN : '');
  // Auction base: same reasoning as social — web derives port 18086 client-side (net/config.ts
  // getAuctionBaseUrl), off-origin targets have no same-origin backend so it must be baked absolute.
  const auctionBase = isPlaygama ? '' : process.env.NW_AUCTION_BASE || (isWechatLayout ? LOCAL_STACK : '') || (bakesRemoteBases ? REMOTE_ORIGIN : '');

  // Guard against the 2026-08-02 production incident: net/config.ts's getSocialBaseUrl()/getAuctionBaseUrl()
  // fall back to deriving a dev-only port (8085/18086) from NW_WORLD_BASE whenever their own env var is
  // unset — correct for local dev (worldBase defaults to localhost there too), but once a non-mobile
  // build bakes NW_WORLD_BASE to a real domain (production web: Caddy does *path* routing on one origin,
  // not per-service ports), that derived port is an internal Docker-only address, unreachable from
  // outside. NW_SOCIAL_BASE got this fix once already; NW_AUCTION_BASE was never added when auctionsvc
  // split out, silently breaking the whole auction house. Fail the build instead of shipping a broken
  // fallback — add new entries here whenever a getXBaseUrl() following this pattern joins net/config.ts.
  const DERIVED_PORT_BACKEND_ENVS = ['NW_SOCIAL_BASE', 'NW_AUCTION_BASE'];
  // `isWechatLayout` is exempt: the guard exists to stop a SHIPPED build baking a real domain into
  // NW_WORLD_BASE while leaving the two derived-port getters to invent an internal Docker address.
  // This target bakes localhost on purpose, and all five values above come from the same constant.
  if (isProd && !bakesRemoteBases && !isWechatLayout && worldBase) {
    for (const key of DERIVED_PORT_BACKEND_ENVS) {
      if (!process.env[key]) {
        throw new Error(
          `${key} must be set explicitly for this build (NW_WORLD_BASE=${worldBase} is baked to a real ` +
          `domain, not empty/localhost) — left unset, net/config.ts derives an internal Docker-only port ` +
          `from NW_WORLD_BASE that is unreachable from outside. See design/product/deploy-cloudflare.md.`
        );
      }
    }
  }
  // WeChat mini-game Plan A asset CDN base URL (ASSET_PACKAGING §4). WeChat builds only:
  // asset/resource publicPath is set to this value so imports are baked into absolute URLs
  // `<CDN>/cdn/<hash>.png`; asset files are output to wechatgame/cdn/ (excluded from the
  // main package by project.config packOptions.ignore and uploaded to the CDN separately).
  // If empty, falls back to relative paths inside the package (whole-package mode, for local
  // IDE testing only). Web/CrazyGames ignore this (same-origin relative URLs).
  const assetCdn = (process.env.NW_ASSET_CDN || '').replace(/\/+$/, '');

  return {
    target: 'web',
    mode: isProd ? 'production' : 'development',
    entry: `./src/entries/${sourceTarget}.ts`,
    devtool: isWechat ? 'source-map' : (isProd ? false : 'source-map'),
    module: {
      rules: [
        {
          test: /\.ts$/,
          exclude: /node_modules/,
          use: {
            loader: 'ts-loader',
            options: {
              // WeChat only: DevTools' own packaging/preview pipeline (and the real-machine debug
              // bridge) run the bundle through a parser that predates ES2020 — `?.`/`??` at any
              // position anywhere in pixigame.js is an immediate "Illegal file" SyntaxError, before
              // a single line of the game ever executes on device (ASSET_PACKAGING_LOG.md §20).
              // tsconfig.json's ES2020 target is otherwise correct (evergreen web/CrazyGames/mobile
              // webviews all support it) — downlevel for this one target only, ts-loader's override
              // compiles that one syntax feature away without touching the shared tsconfig.
              ...(isWechat ? { compilerOptions: { target: 'ES2019' } } : {}),
            },
          },
        },
        // WeChat only: the ts-loader override above only reaches our own .ts sources — PIXI itself
        // (pixi.js-legacy + @pixi/*, plain .js/.mjs in node_modules) ships `?.`/`??` pre-built and
        // ts-loader's `test: /\.ts$/` never touches it. Same "Illegal file" failure, same file
        // (ASSET_PACKAGING_LOG.md §20), different source. No `exclude: /node_modules/` here —
        // node_modules is exactly what needs reaching; scoped to the two offending syntax features
        // only (not a full @babel/preset-env downlevel) to keep this a narrow, auditable patch over
        // a dependency we don't control, matching §4.3's "own the layer, don't lean on somebody
        // else's compat behavior" stance.
        ...(isWechat ? [{
          test: /\.m?js$/,
          use: {
            loader: 'babel-loader',
            options: {
              babelrc: false,
              configFile: false,
              plugins: [
                '@babel/plugin-transform-optional-chaining',
                '@babel/plugin-transform-nullish-coalescing-operator',
              ],
            },
          },
        }] : []),
        {
          test: /\.(png|jpg|gif|webp|mp3|wav|ogg|tao)$/i,
          type: 'asset/resource',
          // WeChat (Plan A): assets go into the cdn/ subdirectory and URLs are baked as
          // absolute CDN addresses; at runtime WechatAssetIO uses downloadFile + local cache
          // (WeChat has no fetch). Web/CrazyGames: default behavior (dist root + same-origin relative URL).
          ...(isWechat ? {
            generator: {
              filename: 'cdn/[contenthash][ext]',
              publicPath: assetCdn ? `${assetCdn}/` : '',
            },
          } : {}),
        },
        { test: /\.css$/i, use: ['style-loader', 'css-loader'] },
      ],
    },
    resolve: {
      extensions: ['.ts', '.js'],
      alias: {
        // @nw/engine = the deterministic core (server/engine/src), consumed as
        // TS source via ts-loader. client's first cross-boundary bridge (§16.7).
        '@nw/engine$': path.resolve(__dirname, '../server/engine/src/index.ts'),
        '@nw/engine': path.resolve(__dirname, '../server/engine/src'),
        // @nw/shared/cards = card catalogue + pure progression constants (cards.ts has zero
        // runtime imports — only `import type` — so it's browser-safe on its own). Lets
        // client/src/game/meta/cardDefs.ts import the real inventory-cap/level constants
        // instead of maintaining a second copy (CHARACTER_CARDS_DESIGN §2/§3). Must precede
        // the general '@nw/shared' entry below (more specific alias wins).
        '@nw/shared/cards': path.resolve(__dirname, '../server/shared/src/cards.ts'),
        // @nw/shared/equipment = equipment catalogue + craft/enhance/salvage/reforge numbers.
        // Same reasoning as '@nw/shared/cards': equipment.ts has zero imports at all (not even
        // `import type`), so it is browser-safe on its own. Lets client/src/game/meta/equipmentDefs.ts
        // re-export the authoritative table instead of hand-copying it (EQUIPMENT_DESIGN §3/§6/§17).
        '@nw/shared/equipment': path.resolve(__dirname, '../server/shared/src/equipment.ts'),
        // @nw/shared/battlepass, /rechargeMilestone, /titles = three more zero-import shared
        // modules (2026-09-10, ADR-087's rule applied a second time). Each one had a hand-copied
        // client mirror whose header said "keep byte-identical to the server table"; the tables
        // were verified byte-identical before the copies were deleted. battlepass.ts and
        // rechargeMilestone.ts import nothing at all; titles.ts has a single `import type` from
        // ladder.ts (also import-free), which erases at compile time. Same "must precede the
        // general '@nw/shared' entry" rule as the two above.
        '@nw/shared/battlepass': path.resolve(__dirname, '../server/shared/src/battlepass.ts'),
        '@nw/shared/rechargeMilestone': path.resolve(__dirname, '../server/shared/src/rechargeMilestone.ts'),
        '@nw/shared/titles': path.resolve(__dirname, '../server/shared/src/titles.ts'),
        '@nw/shared/onboarding': path.resolve(__dirname, '../server/shared/src/onboarding.ts'),
        // @nw/shared/economy/iapTiers = IAP_TIERS_LIST (IOS_RELEASE.md §4.1/§4.1b, ECONOMY_BALANCE
        // §2.2) — zero-import, same treatment as the four above. Lets ShopScene/coins.ts read the
        // `mobileOnly` flag on t099/t199 from the one authoritative table instead of hand-copying a
        // stale 5-tier subset (2026-09-23: the client used to hardcode only the 5 tiers Paddle can
        // sell and never showed t099/t199 on native, even though iOS/Android pay Apple/Google's flat
        // per-txn cut regardless of price — only Paddle's fixed fee makes them uneconomic).
        '@nw/shared/economy/iapTiers': path.resolve(__dirname, '../server/shared/src/economy/iapTiers.ts'),
        // @nw/shared/economy/subscriptions = monthly/year card benefits + USD display prices, for the
        // iOS subscription disclosure dialog. Its only import is type-only, so it stays zero-runtime-import.
        '@nw/shared/economy/subscriptions': path.resolve(__dirname, '../server/shared/src/economy/subscriptions.ts'),
        // @nw/shared = browser-safe slice of server/shared. Points directly to slg/index.ts
        // (pure/deterministic, no Node.js built-ins) to avoid pulling in password/logger
        // which import node:crypto / node:fs / node:path and break webpack browser builds.
        '@nw/shared': path.resolve(__dirname, '../server/shared/src/slg/index.ts'),
        // npm `url` (Node's legacy url module + punycode + qs, ~75 KB minified) → a throwing stub, on
        // every target. Its only importer is @pixi/utils' deprecated `PIXI.utils.url` getter, which
        // nothing reads; see the stub's header and test/nodeUrlStub.test.ts for the contract.
        'url$': path.resolve(__dirname, 'src/platform/stubs/nodeUrl.ts'),
      },
    },
    output: isWechat ? {
      // WeChat shell game.js uses `require('./pixigame.js')`: single IIFE bundle, self-executing.
      // clean:false preserves game.js/game.json/assets/ in the same directory.
      // globalObject=globalThis adapts to the WeChat runtime (no window/self).
      filename: 'pixigame.js',
      path: path.resolve(__dirname, 'wechatgame'),
      clean: false,
      iife: true,
      globalObject: 'globalThis',
      // asyncChunks:false enforces the "single self-executing file" contract above (ASSET_PACKAGING
      // §4.0) instead of merely describing it: any `import()` reachable from the wechat entry is
      // inlined into pixigame.js rather than split into a `<id>.pixigame.js` sibling. Without this,
      // one third-party dynamic import silently (a) emits an extra chunk file that game.js never
      // requires and project.config never packs, and (b) drags webpack's JSONP chunk-loading runtime
      // (document.createElement('script') / importScripts) into the bundle — neither exists in the
      // WeChat runtime, so the first chunk request would throw rather than degrade.
      // Real case (2026-08-17): @capacitor/local-notifications registers its web implementation as
      // `web: () => import('./web')` (Capacitor's standard lazy-impl pattern), and
      // platform/localReminders.ts imports it on every target, not just mobile — that alone produced
      // a stray `90.pixigame.js`. It happened to be unreachable (every call site is behind
      // `Capacitor.isNativePlatform()`, and the loader only runs when a plugin method is actually
      // called), but "unreachable" is a property of today's call sites, not of the build.
      asyncChunks: false,
    } : {
      // Everything content-hashed goes under `static/` — the JS bundle and every
      // `asset/resource` file (png/tao/…). That prefix is not cosmetic: it is what lets
      // the emitted `_headers` (see StaticMetaPlugin below) carry ONE unambiguous
      // `/static/*  Cache-Control: …immutable` rule with **zero overlap** against the
      // fixed-name files that must stay revalidated (index.html / version.json /
      // favicons / the legal pages). Cloudflare's `_headers` has no precedence model —
      // "an incoming request which matches multiple rules' URL patterns will inherit all
      // rules' headers", and a header set twice is *joined with a comma* — so a broad
      // `/*` immutable rule plus a narrow `/index.html` no-cache rule would emit a single
      // self-contradicting `Cache-Control: …immutable, no-cache, must-revalidate` header
      // rather than overriding. Non-overlapping patterns are the only way to express this
      // policy without relying on undocumented matching behaviour (`/*.js`-style splats
      // with a literal suffix are nowhere in the docs either).
      filename: isProd ? 'static/[contenthash].js' : 'static/index.js',
      assetModuleFilename: 'static/[contenthash][ext]',
      path: path.resolve(__dirname, 'dist'),
      clean: true,
    },
    plugins: [
      // WeChat has no HTML host (game.js requires pixigame.js); HtmlWebpackPlugin / version.json / _headers are Web-only.
      // `analyticsBase` feeds the CrazyGames template's pre-bundle load tick (ANALYTICS_DESIGN §3.6f) —
      // the same origin analytics/index.ts derives from NW_API_BASE; empty (no tick) when unbaked.
      ...(isWechat ? [] : [new HtmlWebpackPlugin({
        template: `./public/${sourceTarget}/index.html`,
        analyticsBase: apiBase.replace(/\/api$/, ''),
        buildVersion,
        platform: targetPlatform,
      })]),
      // <link rel="preload"> for the boot-tier assets, so the browser starts fetching them
      // during the bundle download instead of after startApp() runs (ASSET_PACKAGING §11).
      // Needs HtmlWebpackPlugin's hooks, hence WeChat (no HTML host) is excluded.
      // `preconnect`: the backend origins the first post-gate request will hit. Deduped/filtered
      // inside the plugin; the empty (same-origin, reverse-proxied) values drop out on their own.
      ...(isWechat ? [] : [new PreloadBootAssetsPlugin({
        preconnect: [apiBase, worldBase, socialBase, auctionBase],
      })]),
      // Copy marketing landing (home) + legal pages (terms/privacy/refunds/pricing) + branding icons
      // (favicon / apple-touch / PWA manifest, referenced by <link> in the HTML templates) to dist root.
      // home.html is the crawler-readable site Paddle reviews (the game root / is a bare canvas).
      //
      // ⚠ The five web pages are WEB-ONLY, and excluding the two off-origin targets is the point of
      // this condition, not a tidiness pass. They are the web *payment channel's* surface: pay.html
      // loads paddle.js from Paddle's CDN and opens a live checkout; pricing.html/home.html
      // advertise USD coin packs bought through Paddle; refunds.html tells the reader to email a
      // Paddle transaction id.
      // Copying them into the `mobile` build put every one of them inside the iOS app binary (and
      // inside every OTA bundle), with terms.html → refunds.html reachable from the in-app consent
      // gate — an alternative purchase/refund path in a store build, which App Review 3.1.1 treats
      // as grounds for removal. `crazygames` is the same hazard through a different door: that
      // bundle is uploaded wholesale to the portal, so these pages would ship as part of the game
      // there too, and CrazyGames likewise forbids routing players to an outside payment flow.
      // Both link to the hosted copies over https instead (ui/dialogs/ConsentDialog.ts) — which is
      // also the only form that works off-origin: `capacitor://localhost/...` handed to
      // UIApplication.open fails silently, and `/privacy.html` under the portal's domain is a 404.
      // The icons stay — they are branding referenced by the HTML templates, not commerce.
      ...(!isWechat && !isOffOrigin ? [new CopyPlugin({ patterns: [
        { from: 'public/web/home.html' }, { from: 'public/web/terms.html' }, { from: 'public/web/privacy.html' }, { from: 'public/web/refunds.html' }, { from: 'public/web/pricing.html' },
        // pay.html: standalone Paddle checkout surface, set as the Dashboard "Default payment link"
        // (handles hosted-checkout ?_ptxn links from receipts / retry emails). See COMMERCIAL_DESIGN §IAP.
        { from: 'public/web/pay.html' },
        // about.html / support.html are the App Store "Marketing URL" and "Support URL" targets
        // (store-assets-checklist §1.2). They carry NO purchase surface — that is the whole reason
        // they exist rather than pointing Apple at home.html — so 3.1.1 is not what keeps them out
        // of the off-origin builds. They are simply website pages: nothing in the game links to
        // them, so shipping them inside the iOS binary and every OTA bundle would be dead weight,
        // and a store build has no business serving its own marketing site. Same group, different
        // reason; the gate in nativePaymentIsolation.test.ts asserts both lists separately.
        { from: 'public/web/about.html' }, { from: 'public/web/support.html' },
        // The physical-device screen recording linked from App Store Connect's App Review Notes
        // (Guideline 1.2: EULA before login, report, block). Website-only for the same reason as
        // about/support — nothing in the game links to it. Keep the link stable: ASC keeps it
        // across submissions, so a new recording gets a new file name rather than replacing this one.
        { from: 'public/web/review', to: 'review' },
      ] })] : []),
      // Bridge reads its config from next to index.html (WEB_PORTALS.md §11.2).
      ...(isPlaygama ? [new CopyPlugin({ patterns: [{ from: 'public/playgama/playgama-bridge-config.json' }] })] : []),
      // The three large icons follow the same `.hires` rule as imported art (see the swap below): the
      // base file is a palette-quantised copy for the network-loaded targets, and the `mobile` build
      // copies the untouched `.hires` original under the base name. CopyPlugin never goes through
      // module resolution, so the NormalModuleReplacementPlugin cannot do this one for us.
      ...(!isWechat ? [new CopyPlugin({ patterns: [
        { from: 'public/favicon-16.png' }, { from: 'public/favicon-32.png' }, { from: 'public/favicon-48.png' },
        ...['apple-touch-icon.png', 'icon-192.png', 'icon-512.png'].map((name) => {
          const hires = `public/${name.replace(/\.png$/, '.hires.png')}`;
          return isMobile && fs.existsSync(path.resolve(__dirname, hires)) ? { from: hires, to: name } : { from: `public/${name}` };
        }),
        { from: 'public/site.webmanifest' },
      ] })] : []),
      // Emit version.json at build time (for client version polling) and _headers (CF Workers / nginx cache policy).
      ...(isProd && !isWechat ? [{
        apply(compiler) {
          const version = buildVersion;
          compiler.hooks.thisCompilation.tap('StaticMetaPlugin', (compilation) => {
            compilation.hooks.processAssets.tap(
              { name: 'StaticMetaPlugin', stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
              () => {
                compilation.emitAsset('version.json', new webpack.sources.RawSource(JSON.stringify({ v: version })));
                // _headers: Cloudflare Workers static assets support this file for response-header control.
                //
                // ⚠ The `/static/*` rule is the one that actually matters, and it was MISSING until
                // 2026-08-25 — deploy-cloudflare.md's cache table has always claimed contenthashed
                // files are served `immutable`, but only client/nginx.conf (the local Docker sim,
                // which production never goes through) implemented it. Production therefore fell
                // back to the Workers default, measured live on a.gamestao.com as
                // `Cache-Control: public, max-age=0, must-revalidate` — i.e. the 2 MB bundle AND
                // every single hashed png/tao paid a conditional request (304) on every session,
                // with the bundle's revalidation sitting on the critical path ahead of parse.
                // That silently ate a good part of what §11's <link rel=preload> tiering bought.
                //
                // Both patterns below are non-overlapping BY CONSTRUCTION (see output.filename /
                // assetModuleFilename above for why that is a hard requirement, not tidiness):
                // everything content-hashed lives under `static/`, everything fixed-name at root.
                const headers = [
                  // Content-hashed: a changed byte mints a new filename, so the old URL can never
                  // go stale. Covers the JS bundle and every asset/resource file.
                  '/static/*',
                  '  Cache-Control: public, max-age=31536000, immutable',
                  '/index.html',
                  '  Cache-Control: no-cache, must-revalidate',
                  '/version.json',
                  '  Cache-Control: no-cache, must-revalidate',
                ].join('\n');
                compilation.emitAsset('_headers', new webpack.sources.RawSource(headers));
              }
            );
          });
        },
      }] : []),
      // High-res/compressed asset split (client-resource-mgmt audit 2026-07-29): the native app
      // shell (Capacitor + Capgo OTA) bundles its assets locally and mostly reads from its own
      // persistent cache between infrequent OTA updates, so it can afford noticeably larger source
      // art than web/WeChat/CrazyGames, where the same file is re-fetched over the network (subject
      // to the L0 boot-manifest budget, ASSET_PACKAGING §4) every session. Convention: any asset
      // that grows a same-directory `<name>.hires.<ext>` sibling automatically resolves to that
      // sibling on the `mobile` build only — every other target keeps importing the base (kept
      // deliberately compressed/small) file, and call sites never change. Purely opt-in: an asset
      // with no `.hires` sibling is completely unaffected on every target. First applied to
      // logo.png (497KB @512px, ~25% of the L0 boot budget) → a 129KB @256px default (plenty for
      // its actual ~150-160 design-px header display size) + a 1.9MB @1024px mobile-only sibling.
      ...(isMobile ? [
        new webpack.NormalModuleReplacementPlugin(
          /\.(png|jpe?g|webp)$/i,
          (resource) => {
            if (/\.hires\.[^.]+$/i.test(resource.request)) return; // already the hi-res file itself
            const hiresRequest = resource.request.replace(/(\.[^.]+)$/, '.hires$1');
            const abs = path.resolve(resource.context, hiresRequest);
            if (fs.existsSync(abs)) resource.request = hiresRequest;
          },
        ),
      ] : []),
      // Native-only Capacitor packages → no-op stubs on every non-mobile target. Mirror image of the
      // `.hires` swap above: same "one source tree, several targets" idiom, applied to code instead
      // of art. Capacitor's runtime only means anything inside the iOS shell, which loads the
      // `mobile` build alone, so on web/crazygames/wechat these packages are dead weight — but an
      // unconditional top-level `import` puts them in the graph regardless, and a bundler cannot know
      // that the *web* implementation they ship (a real browser-Notification-API one, in
      // local-notifications' case) is unreachable behind `Capacitor.isNativePlatform()`. Swapping the
      // request drops ~12 KB from three bundles at once; it matters most for wechat, the one with a
      // hard budget (main package ≤4 MB, ASSET_PACKAGING §4). Each stub documents the surface it
      // covers and the rule for extending it.
      // Scope: these two are what platform/localReminders.ts imports — the only unconditional
      // Capacitor import in the shared graph. platform/ota.ts (@capgo/capacitor-updater) is already
      // mobile-only by *reachability*: entries/mobile.ts is its sole importer, so the other entries
      // never pull it in. platform/nativeAds.ts / iap.ts have no package behind them at all — they
      // read `window.NWAds` / `window.NWBilling` globals injected by the shell. Add a row here (plus
      // a stub) if a native-only package ever joins the shared graph.
      ...(isMobile ? [] : [
        [/^@capacitor\/core$/, 'src/platform/stubs/capacitorCore.ts'],
        [/^@capacitor\/local-notifications$/, 'src/platform/stubs/localNotifications.ts'],
      ].map(([pkg, stub]) => new webpack.NormalModuleReplacementPlugin(
        pkg,
        path.resolve(__dirname, stub),
      ))),
      // …and the swap in the other direction: web-only code kept OUT of the off-origin bundles.
      // Same mechanism, different reason — the two above are about bytes, this one is about what a
      // published build is allowed to contain. `platform/web/paddleCheckout.ts` loads paddle.js from
      // Paddle's CDN and opens a hosted checkout; inside the iOS app that is an alternative purchase
      // mechanism (App Review 3.1.1), and a payment SDK we would be shipping undisclosed in an app
      // that bills through StoreKit. On CrazyGames it is the outside-payment flow the portal
      // forbids, in a package they host. WebPlatform is shared by every target, so reachability
      // alone can't keep it out — the runtime guards (WebPlatform.iapKind / CrazyGamesPlatform's
      // null iapKind / nativeShell.ts) stop callers, and this stops it being in the bundle at all.
      ...(isOffOrigin ? [new webpack.NormalModuleReplacementPlugin(
        /^\.\/paddleCheckout$/,
        path.resolve(__dirname, 'src/platform/stubs/paddleCheckout.ts'),
      )] : []),
      new webpack.DefinePlugin({
        TARGET: JSON.stringify(targetPlatform),
        // …and the same value under the name the code actually reads. A key without dots only
        // replaces a *free variable* `TARGET`, but all three readers spell it `globalThis.TARGET`
        // (app/appConstants.ts, analytics/index.ts, net/anomaly/reporter.ts) — a member expression,
        // which DefinePlugin rewrites only when the key says so, exactly as the __NW_*__ rows below
        // have always done. So until 2026-09-04 the substitution silently never happened: every
        // wechat and crazygames build read `undefined` and called itself 'web' — in analytics, in
        // the anomaly log's `platform` field, and in the X-NW-Platform header that picks the
        // recharged-pool bucket (ADR-020). Compile-probed by targetGlobalCompile.test.ts, because
        // this is the failure mode a config-reading test cannot see.
        'globalThis.TARGET': JSON.stringify(targetPlatform),
        'globalThis.__NW_API_BASE__': JSON.stringify(apiBase),
        'globalThis.__NW_GATEWAY_WS__': JSON.stringify(gatewayWs),
        'globalThis.__NW_BUILD_VERSION__': JSON.stringify(buildVersion),
        'globalThis.__NW_WORLD_BASE__': JSON.stringify(worldBase),
        'globalThis.__NW_SOCIAL_BASE__': JSON.stringify(socialBase),
        'globalThis.__NW_AUCTION_BASE__': JSON.stringify(auctionBase),
        'globalThis.__NW_Y8_APP_ID__': JSON.stringify(y8AppId),
        'globalThis.__NW_Y8_GAME_ID__': JSON.stringify(y8GameId),
      }),
    ],
    devServer: {
      static: [
        { directory: path.join(__dirname, 'dist'), publicPath: '/' },
        { directory: path.join(__dirname, 'src/assets'), publicPath: '/assets' },
      ],
      hot: true,
      open: true,
      port: 19090,
    },
    optimization: {
      minimize: isProd,
      // Keep the source names of Scene classes through minification. The anomaly channel stamps the
      // active scene on ANR reports via `SceneManager` reading `scene.constructor.name` — with default
      // terser mangling that name collapses to a 2-char alias (e.g. WorldMapScene→"hf", LobbyScene→"$t"),
      // making the `anr.scene` breadcrumb unreadable in Loki. Scoping keep_classnames to /Scene$/ preserves
      // exactly those names (all scenes end in "Scene") at negligible bundle cost, leaving every other
      // class mangled as before.
      minimizer: [new TerserPlugin({ terserOptions: { keep_classnames: /Scene$/ } })],
    },
  };
};
