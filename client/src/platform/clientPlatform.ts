/**
 * The client's platform name — the TARGET global injected at build time, narrowed to the values the
 * server allow-lists (`X-NW-Platform`, analytics `platform`, signup cohort). One source for every
 * reader so a new build target cannot be reported as 'web' by one of them and as itself by another.
 *
 * `itch` / `newgrounds` / `y8` are the self-test web-portal builds and `site` the own-domain guest build at
 * play.gamestao.com (design/game/WEB_PORTALS.md §8); they mirror server/shared/src/webPortals.ts.
 *
 * `playgama` is a portal build too, but offline-only (WEB_PORTALS.md §11): it never talks to our
 * server, so it is deliberately absent from WEB_PORTAL_TARGETS (that list means "off-origin with a
 * backend") and from the server allow-list.
 */
export const WEB_PORTAL_TARGETS = ['itch', 'newgrounds', 'site', 'y8'] as const;
export type WebPortalTarget = (typeof WEB_PORTAL_TARGETS)[number];
export type ClientPlatformName = 'web' | 'wechat' | 'crazygames' | 'playgama' | WebPortalTarget;

/** Builds that run as a guest-only game on a third-party portal's domain (CrazyGames and the self-test portals). */
export function isPortalBuild(name: ClientPlatformName = clientPlatformName()): boolean {
  return name === 'crazygames' || name === 'playgama' || (WEB_PORTAL_TARGETS as readonly string[]).includes(name);
}

export function clientPlatformName(): ClientPlatformName {
  const t = (globalThis as { TARGET?: string }).TARGET ?? '';
  if (t === 'wechat' || t === 'crazygames' || t === 'playgama') return t;
  if ((WEB_PORTAL_TARGETS as readonly string[]).includes(t)) return t as WebPortalTarget;
  return 'web';
}
