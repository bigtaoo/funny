// TTL index helper: createIndex alone can't change an existing TTL index's expireAfterSeconds — Mongo
// rejects the call with IndexOptionsConflict (code 85), which would take ensureIndexes (and the service's
// boot) down with it. So a retention change goes through here: drop the stale index, then recreate it.
// Rows already in the collection are re-judged against the new window (TTL is computed from the anchor
// field at sweep time, not stamped on insert), so a longer window also extends existing messages.
import type { Collection, Document, IndexSpecification } from 'mongodb';

/** Mongo error codes tolerated while reconciling: the collection or index doesn't exist (yet / any more). */
const NAMESPACE_NOT_FOUND = 26;
const INDEX_NOT_FOUND = 27;

function codeOf(e: unknown): number | undefined {
  return (e as { code?: number } | null)?.code;
}

/** Ensure a single-field TTL index on `field` with exactly `expireAfterSeconds`, replacing a stale one. */
export async function ensureTtlIndex<T extends Document>(
  coll: Collection<T>,
  field: string,
  expireAfterSeconds: number,
): Promise<void> {
  const name = `${field}_1`;
  let existing: { name?: string; expireAfterSeconds?: number } | undefined;
  try {
    existing = (await coll.indexes()).find((i) => i.name === name);
  } catch (e) {
    if (codeOf(e) !== NAMESPACE_NOT_FOUND) throw e;
  }
  if (existing && existing.expireAfterSeconds !== expireAfterSeconds) {
    // Another instance booting at the same moment may have dropped it first — that's fine.
    try {
      await coll.dropIndex(name);
    } catch (e) {
      if (codeOf(e) !== INDEX_NOT_FOUND) throw e;
    }
  }
  await coll.createIndex({ [field]: 1 } as IndexSpecification, { expireAfterSeconds });
}
