import type { IStorage } from '../IPlatform';
import type { PlaygamaBridge } from './bridge';

/**
 * The game's synchronous {@link IStorage} over Bridge storage (asynchronous) — WEB_PORTALS.md §11.3.
 *
 * The game uses ~34 fixed `nw_*` keys plus dynamic ones, so instead of a key list that has to be kept
 * in sync, Bridge holds ONE key ({@link STORE_KEY}) whose value is a JSON object of every key/value.
 * It is read once at boot; reads come from memory, writes mark it dirty and are written back after
 * {@link FLUSH_DELAY_MS}, or at once via {@link flush} (tab hidden, Bridge pause, pagehide).
 */
export const STORE_KEY = 'nw_store';
const FLUSH_DELAY_MS = 1000;

export class BridgeStore implements IStorage {
  private timer: ReturnType<typeof setTimeout> | null = null;

  private constructor(
    private readonly bridge: PlaygamaBridge,
    private readonly data: Map<string, string>,
  ) {}

  static async create(bridge: PlaygamaBridge): Promise<BridgeStore> {
    return new BridgeStore(bridge, parseBlob(await bridge.load(STORE_KEY)));
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    const v = String(value);
    if (this.data.get(key) === v) return;
    this.data.set(key, v);
    this.schedule();
  }

  removeItem(key: string): void {
    if (this.data.delete(key)) this.schedule();
  }

  /** Writes the pending change now; a no-op when nothing changed. */
  flush(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.bridge.save(STORE_KEY, JSON.stringify(Object.fromEntries(this.data)));
  }

  private schedule(): void {
    if (this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.bridge.save(STORE_KEY, JSON.stringify(Object.fromEntries(this.data)));
    }, FLUSH_DELAY_MS);
  }
}

/** A stored blob back into a map; anything that is not a JSON object of strings is an empty store. */
export function parseBlob(raw: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!raw) return out;
  try {
    const obj: unknown = JSON.parse(raw);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        if (typeof v === 'string') out.set(k, v);
      }
    }
  } catch {
    /* a corrupt blob starts a fresh save rather than blocking the boot */
  }
  return out;
}
