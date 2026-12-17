import { DEFAULT_PREFERENCES, scoreHackathon, type Scorable } from "./scoring";

type StatusListing = Pick<Scorable,
  "format" | "canadaEligible" | "openEnded" | "freeStack" |
  "requiredPlatform" | "prizeTotalUsd" | "deadlineAt"
> & {
  name: string;
  sources: readonly { site: string }[];
  enrichedAt?: number;
};

/** Public diagnostics never use stored scores or legacy single-owner taste. */
export function rankPublicStatusMatches(rows: readonly StatusListing[], now: number) {
  return rows
    .filter((row) => row.deadlineAt === undefined || row.deadlineAt > now)
    .map(({ name, sources, enrichedAt, format, canadaEligible, openEnded,
      freeStack, requiredPlatform, prizeTotalUsd, deadlineAt }) => {
      const { score, reasons } = scoreHackathon(
        { format, canadaEligible, openEnded, freeStack, requiredPlatform, prizeTotalUsd, deadlineAt },
        DEFAULT_PREFERENCES,
        now,
      );
      return { name, format, canadaEligible, prizeTotalUsd, deadlineAt, enrichedAt,
        sources: sources.map(({ site }) => ({ site })), score, scoreReasons: reasons };
    })
    .sort((a, b) => b.score - a.score);
}
