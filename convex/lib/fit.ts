// Turns a score breakdown into a short, plain-language verdict for a card:
// "Great fit: online, open to Canada, $25k in prizes. But: in person only."

import type { Reason } from "./scoring";

export type FitLevel = "great" | "good" | "maybe" | "poor";

export function fitLevel(score: number): FitLevel {
  if (score >= 110) return "great";
  if (score >= 80) return "good";
  if (score >= 40) return "maybe";
  return "poor";
}

const LABEL: Record<FitLevel, string> = {
  great: "Great fit",
  good: "Good fit",
  maybe: "Maybe",
  poor: "Poor fit",
};

const isTaste = (r: Reason) => r.label.startsWith("Similar to");

export function fitSummary(score: number, reasons: Reason[]) {
  const level = fitLevel(score);
  const pros = reasons
    .filter((r) => r.points > 0 && !isTaste(r))
    .sort((a, b) => b.points - a.points)
    .slice(0, 3)
    .map((r) => lower(r.label));
  const cons = reasons
    .filter((r) => r.points < 0 && !isTaste(r))
    .sort((a, b) => a.points - b.points)
    .slice(0, 2)
    .map((r) => lower(r.label));
  const taste = reasons.find(isTaste);
  return {
    level,
    label: LABEL[level],
    pros,
    cons,
    taste: taste ? { text: taste.label, positive: taste.points > 0 } : undefined,
  };
}

function lower(s: string) {
  // Keep acronyms and money ("$25k", "MLH") intact; lowercase ordinary words.
  return /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}
