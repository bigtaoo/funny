/**
 * First-touch acquisition source (design/game/ANALYTICS_DESIGN.md §3.6j): the `?src=` tag of the
 * recruiting link a player first arrived through (`?utm_source=` is accepted as an alias), so each
 * channel of the core-loop validation experiment (CORE_LOOP_VALIDATION.md §3.2) can be measured apart.
 *
 * Only a short slug is ever kept — the same rule as server/shared/src/webPortals.ts
 * ACQUISITION_SOURCE_PATTERN, which both servers re-check — so free text or personal data in the URL
 * can never travel any further. The first valid value is persisted and wins over every later link.
 *
 * The URL itself is read by the platform (`IPlatform.getLaunchSource`, web builds only); this module
 * owns normalisation, persistence and the process-wide value read by analytics and ApiClient.
 */
import type { IPlatform, IStorage } from './IPlatform';

export const ACQUISITION_SOURCE_KEY = 'nw_src';
export const ACQUISITION_SOURCE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

/** Lower-cased, trimmed slug, or null when `raw` does not fit the pattern. */
export function normalizeAcquisitionSource(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  return ACQUISITION_SOURCE_PATTERN.test(v) ? v : null;
}

/**
 * First touch wins: a valid stored value is returned unchanged; otherwise a valid launch value is
 * stored (best-effort) and returned; otherwise null (organic traffic).
 */
export function resolveAcquisitionSource(storage: IStorage, launchRaw: string | null | undefined): string | null {
  let stored: string | null = null;
  try { stored = normalizeAcquisitionSource(storage.getItem(ACQUISITION_SOURCE_KEY)); } catch { /* storage blocked */ }
  if (stored) return stored;
  const fresh = normalizeAcquisitionSource(launchRaw);
  if (fresh) {
    try { storage.setItem(ACQUISITION_SOURCE_KEY, fresh); } catch { /* still used for this session */ }
  }
  return fresh;
}

let current: string | null = null;

/** Resolve once at startup (createAppCore), before analytics init and the first auth request. */
export function captureAcquisitionSource(platform: Pick<IPlatform, 'storage' | 'getLaunchSource'>): string | null {
  current = resolveAcquisitionSource(platform.storage, platform.getLaunchSource?.() ?? null);
  return current;
}

/** The value captured at startup; null for organic traffic or before capture. */
export function acquisitionSource(): string | null {
  return current;
}
