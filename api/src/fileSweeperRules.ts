/* Which stored attachments no record points to any more. Kept apart from the sweeper so it can be tested alone. */

const GRACE_MS = 24 * 60 * 60 * 1000;
const SUSPICIOUS = 50;

export type StoredObject = { key: string; modifiedAt: Date };

export function orphanedKeys(stored: StoredObject[], referenced: Set<string>, now = new Date()): string[] {
  // A database that references nothing is more likely the wrong database than an empty company.
  if (referenced.size === 0) return [];
  // The grace period covers an upload whose record has not been committed yet.
  const orphans = stored.filter((o) => !referenced.has(o.key) && now.getTime() - o.modifiedAt.getTime() > GRACE_MS).map((o) => o.key);
  // Deleting most of the files at once is not ordinary clean-up: leave them for a person to look at.
  return orphans.length > SUSPICIOUS && orphans.length > referenced.size ? [] : orphans;
}
