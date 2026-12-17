"use node";
// Supermemory partner integration: the only file that talks to Supermemory.
// Stores why each visitor liked, dismissed or entered a hackathon, and searches
// those memories to give new listings a learned "taste" boost.

import { Supermemory, SupermemoryError } from "supermemory";

/** Each visitor gets their own memory space, keyed by their anonymous id. */
export function namespaceFor(visitorId: string) {
  return `hackathon-radar-${visitorId}`;
}

export type MemoryKind = "like" | "dismiss" | "entered";

let client: Supermemory | null = null;

function getClient(): Supermemory {
  const apiKey = process.env.SUPERMEMORY_API_KEY;
  if (!apiKey) {
    throw new Error("SUPERMEMORY_API_KEY is not set in the Convex environment");
  }
  client ??= new Supermemory({ apiKey, maxRetries: 2, timeoutInSeconds: 30 });
  return client;
}

export function supermemoryConfigured() {
  return Boolean(process.env.SUPERMEMORY_API_KEY);
}

const SUPPORTING_CONTEXT =
  "These are one developer's reactions to hackathon listings. Learn which kinds of hackathons they like, enter, or dismiss and why: themes, prize size, platform requirements, online vs in person, eligibility, timing.";

export async function rememberReaction(input: {
  visitorId: string;
  actionId: string;
  kind: MemoryKind;
  hackathonName: string;
  description: string;
  reason?: string;
}): Promise<string> {
  const verb =
    input.kind === "like"
      ? "liked"
      : input.kind === "entered"
        ? "entered"
        : "dismissed";
  const content = [
    `The developer ${verb} the hackathon "${input.hackathonName}".`,
    input.reason ? `Their reason: ${input.reason}.` : undefined,
    `About it: ${input.description}`,
  ]
    .filter(Boolean)
    .join("\n");
  const res = await getClient().add(namespaceFor(input.visitorId), {
    content,
    id: `action-${input.actionId}`,
    supportingContext: SUPPORTING_CONTEXT,
    metadata: { kind: input.kind, hackathon: input.hackathonName },
    date: new Date().toISOString(),
    // Optional: SUPERMEMORY_DREAMING=instant makes Supermemory extract
    // memories (and so update the visitor's profile) within about a minute,
    // at one extra billed operation per reaction. Unset keeps its default.
    ...(process.env.SUPERMEMORY_DREAMING === "instant" ? { dreaming: "instant" as const } : {}),
  });
  return res.id;
}

/**
 * Whether Supermemory has finished indexing a stored reaction, so a search
 * can find it. One cheap read; it does not search.
 */
export async function reactionIndexed(visitorId: string, memoryId: string): Promise<boolean> {
  const doc = await getClient().documents.get(namespaceFor(visitorId), memoryId);
  return doc.system.status === "done";
}

const ALREADY_GONE = /not.?found|no such|does not exist|already (deleted|removed)|404/i;

/**
 * Remove reactions the visitor has taken back, with everything Supermemory
 * derived from them. Takes the ids `rememberReaction` returned. A memory that
 * is already gone counts as removed; `failed` lists any Supermemory kept.
 */
export async function forgetReactions(
  visitorId: string,
  memoryIds: string[],
): Promise<{ gone: string[]; failed: { id: string; error: string }[] }> {
  if (memoryIds.length === 0) return { gone: [], failed: [] };
  try {
    const { errors } = await getClient().documents.delete(namespaceFor(visitorId), {
      ids: memoryIds,
    });
    const failed = (errors ?? []).filter((e) => !ALREADY_GONE.test(e.error));
    const kept = new Set(failed.map((e) => e.id));
    return { gone: memoryIds.filter((id) => !kept.has(id)), failed };
  } catch (e) {
    // The visitor's whole memory space no longer exists: nothing left to remove.
    if (e instanceof SupermemoryError && e.statusCode === 404) {
      return { gone: memoryIds, failed: [] };
    }
    throw e;
  }
}

/**
 * Score how close a hackathon is to what this visitor liked vs dismissed.
 * Returns a boost in [-20, 20] and a short reason, or null with no signal.
 */
export async function tasteFor(visitorId: string, description: string): Promise<{
  boost: number;
  reason: string;
} | null> {
  const { results } = await getClient().search(namespaceFor(visitorId), {
    query: description,
    searchMode: "hybrid",
    limit: 6,
    threshold: 0.35,
  });
  let pos = 0;
  let neg = 0;
  let top: { kind: string; text: string; sim: number } | null = null;
  for (const r of results) {
    const kind = String(r.metadata?.kind ?? "");
    const sim = r.similarity ?? 0;
    if (kind === "like" || kind === "entered") pos += sim;
    else if (kind === "dismiss") neg += sim;
    else continue;
    if (!top || sim > top.sim) {
      top = { kind, text: String(r.metadata?.hackathon ?? r.memory ?? ""), sim };
    }
  }
  if (!top || (pos === 0 && neg === 0)) return null;
  const boost = Math.max(-20, Math.min(20, Math.round((pos - neg) * 15)));
  if (boost === 0) return null;
  const reason =
    boost > 0
      ? `Similar to ${top.kind === "entered" ? "one you entered" : "one you liked"}${top.text ? `: ${top.text}` : ""}`
      : `Similar to one you dismissed${top.text ? `: ${top.text}` : ""}`;
  return { boost, reason };
}

/** Plain-language summary of what Supermemory has learned, for the UI. */
export async function learnedProfile(visitorId: string): Promise<string[]> {
  const { profile } = await getClient().profile(namespaceFor(visitorId));
  return [...profile.static, ...profile.dynamic]
    .map((m) => m.memory)
    .filter(Boolean)
    .slice(0, 8);
}
