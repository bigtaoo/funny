/**
 * Web game portals the guest build ships to for self-testing (design/game/WEB_PORTALS.md). Each value is
 * both the client's webpack TARGET and the `X-NW-Platform` / analytics `platform` it reports, so the
 * channels are counted apart everywhere the platform is an allow-listed dimension.
 *
 * `site` is the same guest build hosted on our own domain (play.gamestao.com, WEB_PORTALS.md §8): the
 * landing page for recruiting links, which carry a `?src=` tag that an itch iframe could not receive.
 */
export const WEB_PORTAL_PLATFORMS = ['itch', 'newgrounds', 'site', 'y8'] as const;

/**
 * Recruiting-link tag (`?src=` / `utm_source`, ANALYTICS_DESIGN §3.6j): a short lowercase slug naming the
 * channel, e.g. `reddit_towerdefense`. Anything else — free text, a name, an e-mail — is rejected, so
 * the tag can never carry personal data. The client normalises with the same rule
 * (client/src/platform/acquisitionSource.ts).
 */
export const ACQUISITION_SOURCE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

/** `raw` as a valid acquisition-source slug, or undefined. Not lowercased: the client sends it normalised. */
export function asAcquisitionSource(raw: unknown): string | undefined {
  return typeof raw === 'string' && ACQUISITION_SOURCE_PATTERN.test(raw) ? raw : undefined;
}
export type WebPortalPlatform = (typeof WEB_PORTAL_PLATFORMS)[number];

export function isWebPortalPlatform(p: unknown): p is WebPortalPlatform {
  return (WEB_PORTAL_PLATFORMS as readonly unknown[]).includes(p);
}
