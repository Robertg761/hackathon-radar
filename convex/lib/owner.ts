// Single-owner lock. Set OWNER_KEY on the Convex deployment; the owner opens
// the site once with ?key=<value> and the browser remembers it. Visitors can
// browse but not change likes, dismissals, preferences or memories.
// With no OWNER_KEY set, the app stays open (handy for local dev).

export function ownerLockEnabled() {
  return Boolean(process.env.OWNER_KEY);
}

export function assertOwner(key: string | undefined) {
  const expected = process.env.OWNER_KEY;
  if (!expected) return;
  if (key !== expected) {
    throw new Error("Read-only demo: only the owner can change this.");
  }
}
