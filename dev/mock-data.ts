// Sample data for the UI preview (npm run dev:mock). Names, sites, deadlines and
// prizes are copied from real listings the radar found on 2026-12-16.
import type { EligibilityEvidence } from "../convex/lib/eligibilityEvidence";
import { canadaEligibility } from "../convex/lib/normalize";
import { DEFAULT_PREFERENCES, scoreHackathon } from "../convex/lib/scoring";

type Row = [
  string,
  string,
  string,
  "online" | "in_person",
  number | null,
  Partial<{
    open: "yes" | "no";
    free: "yes" | "no";
    platform: string;
    /** Where entrants may live. Online events default to worldwide. */
    regions: string[];
    excluded: string[];
    notes: string;
    url: string;
    evidence: EligibilityEvidence;
    themes: string[];
    tagline: string;
    taste: [number, string];
    status: string;
    isNew: boolean;
    loc: string;
  }>?,
];

const ROWS: Row[] = [
  [
    "Zyrelyx Global AI Hackathon",
    "devpost",
    "2026-12-31T15:15",
    "online",
    15000,
    {
      open: "yes",
      free: "yes",
      themes: ["AI", "Global"],
      tagline: "Build anything with AI. Any stack, any idea, from anywhere.",
      isNew: true,
    },
  ],
  [
    "Open Agentic Web Challenge",
    "devpost",
    "2027-01-11T16:00",
    "online",
    10000,
    {
      open: "yes",
      free: "yes",
      themes: ["AI", "Agents", "Web"],
      tagline: "Agents that browse, act and cooperate on the open web.",
      taste: [8, "Similar to agent hackathons you liked"],
    },
  ],
  [
    "Syntax Hacks 2026",
    "devpost",
    "2027-01-17T22:00",
    "online",
    9420,
    {
      open: "yes",
      free: "yes",
      themes: ["Beginner friendly"],
      tagline: "A month-long online hackathon for students and new builders.",
      status: "liked",
    },
  ],
  [
    "Arbiter Hacks V1",
    "devpost",
    "2026-12-21T05:00",
    "online",
    7800,
    { open: "yes", free: "yes", themes: ["Open"], isNew: true },
  ],
  [
    "ConstructEd 2026",
    "devpost",
    "2026-12-29T05:45",
    "online",
    500,
    { open: "yes", free: "yes", themes: ["Education"] },
  ],
  [
    "NeuroAI Hackathon",
    "devpost",
    "2026-12-27T00:00",
    "online",
    50,
    { open: "yes", free: "yes", themes: ["Neuroscience", "AI"] },
  ],
  [
    "Twilio Voice AI Hackathon",
    "devpost",
    "2027-01-26T00:00",
    "online",
    30000,
    {
      open: "no",
      free: "no",
      platform: "Twilio",
      url: "https://twilio.devpost.com/",
      evidence: {
        text: "Above legal age of majority in country of residence\nAll countries/territories, excluding standard exceptions",
        url: "https://twilio.devpost.com/",
      },
      // Country remains an estimate; the full rules have local exclusions.
      regions: ["United States", "Canada"],
      themes: ["Voice", "AI"],
      taste: [-8, "Similar to sponsor-locked ones you dismissed"],
    },
  ],
  [
    "Stellar Hacks: Full Orbit",
    "dorahacks",
    "2026-12-29T00:00",
    "online",
    10000,
    {
      open: "no",
      platform: "Stellar",
      regions: [],
      excluded: ["Brazil", "Italy"],
      notes: "Open worldwide except where prohibited.",
      themes: ["Web3"],
      isNew: true,
    },
  ],
  [
    "HackTheFashion Global'26",
    "devpost",
    "2026-12-31T00:00",
    "online",
    5000,
    { themes: ["Fashion"] },
  ],
  [
    "Dark Factory Hackathon",
    "starfield",
    "2026-12-21T00:00",
    "online",
    3500,
    { open: "yes", themes: ["AI", "Manufacturing"] },
  ],
  [
    "Cloud9 x JetBrains: Sky's The Limit Hackathon 2026",
    "devpost",
    "2027-01-12T00:00",
    "online",
    25000,
    {
      open: "no",
      platform: "JetBrains",
      excluded: ["Brazil", "Quebec", "Russia", "Crimea", "Cuba", "Iran", "North Korea"],
      url: "https://cloud9.devpost.com/",
      evidence: {
        text: "Individuals who are at least the age of majority where they reside as of the time of entry (“Eligible Individuals”);",
        url: "https://cloud9.devpost.com/rules",
      },
      themes: ["Games", "Esports"],
    },
  ],
  [
    "Sample Hackathon (demo only)",
    "demo",
    "2027-01-10T00:00",
    "online",
    null,
    { regions: [], tagline: "Example with no published organizer eligibility wording." },
  ],
  [
    "CODERAVE 2.0",
    "devfolio",
    "2027-01-15T18:29",
    "online",
    null,
    {
      regions: ["India"],
      url: "https://coderave-2.devfolio.co/",
      evidence: {
        text: "Open to eligible student teams from colleges and universities across India.",
        url: "https://coderave-2.devfolio.co/",
      },
    },
  ],
  [
    "Ultimate AI Game Hackathon",
    "starfield",
    "2027-01-31T00:00",
    "online",
    null,
    { themes: ["Games", "AI"] },
  ],
  [
    "Hack Canada 2027",
    "mlh",
    "2027-01-10T00:00",
    "in_person",
    null,
    { regions: ["Canada"], loc: "Waterloo, Ontario, CA" },
  ],
  [
    "UofTHacks",
    "mlh",
    "2027-01-17T00:00",
    "in_person",
    null,
    { regions: ["Canada"], loc: "Toronto, Ontario, CA" },
  ],
  [
    "HackTU 8.0",
    "mlh+devfolio",
    "2027-02-06T00:00",
    "in_person",
    null,
    { loc: "Patiala, Punjab, IN" },
  ],
  [
    "Codegeist 2026: Build with context. Ship with confidence.",
    "devpost",
    "2026-12-22T00:00",
    "online",
    120000,
    {
      open: "no",
      free: "no",
      platform: "Atlassian Forge",
      excluded: ["Brazil", "Quebec", "Russia", "Belarus", "Crimea", "Cuba", "Iran", "North Korea", "Syria", "Sudan", "Myanmar"],
      url: "https://codegeist2026.devpost.com/",
      evidence: {
        text: "Individuals who are at least the age of majority where they reside as of the time of entry (“Eligible Individuals”);",
        url: "https://codegeist2026.devpost.com/rules",
      },
      themes: ["Atlassian"],
    },
  ],
];

export const NOW = Date.parse("2026-12-16T04:20:00Z");

export const hackathons = ROWS.map(
  ([name, sites, dl, format, prize, o = {}], i) => {
    // The region fields a real listing stores; eligibility follows from them.
    const regionsAllowed =
      o.regions ?? (format === "online" ? ["Worldwide"] : undefined);
    const base = {
      format,
      regionsAllowed: regionsAllowed?.length ? regionsAllowed : undefined,
      regionsExcluded: o.excluded,
      eligibilityNotes: o.notes,
      eligibilityEvidence: o.evidence,
      location: o.loc,
      canadaEligible: canadaEligibility({
        regionsAllowed,
        regionsExcluded: o.excluded,
        notes: o.notes,
        rules: o.evidence?.text,
      }),
      openEnded: (o.open ?? "unknown") as "yes" | "no" | "unknown",
      freeStack: (o.free ?? "unknown") as "yes" | "no" | "unknown",
      requiredPlatform: o.platform,
      prizeTotalUsd: prize ?? undefined,
      deadlineAt: Date.parse(dl + ":00Z"),
      tasteBoost: o.taste?.[0],
      tasteReason: o.taste?.[1],
    };
    const { score, reasons } = scoreHackathon(base, DEFAULT_PREFERENCES, NOW);
    return {
      ...base,
      _id: `h${i}`,
      _creationTime: 0,
      dedupeKey: `k${i}`,
      name,
      url: o.url ?? "#",
      tagline: o.tagline,
      sources: sites.split("+").map((site) => ({ site, url: o.url ?? "#" })),
      prizeSummary: prize ? `$${prize.toLocaleString()} in prizes` : undefined,
      themes: o.themes ?? [],
      firstSeenAt: o.isNew ? NOW - 3_600_000 : NOW - 5 * 86_400_000,
      lastSeenAt: NOW,
      enrichedAt: i < 10 ? NOW : undefined,
      score,
      scoreReasons: reasons,
      myStatus: o.status,
    };
  },
).sort((a, b) => b.score - a.score);

export const arrival = (() => {
  const base = {
    format: "online" as const,
    regionsAllowed: ["Worldwide"] as string[] | undefined,
    regionsExcluded: undefined as string[] | undefined,
    eligibilityNotes: undefined as string | undefined,
    location: undefined as string | undefined,
    canadaEligible: "yes" as const,
    openEnded: "yes" as const,
    freeStack: "yes" as const,
    requiredPlatform: undefined as string | undefined,
    prizeTotalUsd: 20000,
    deadlineAt: NOW + 24 * 86_400_000,
  };
  const { score, reasons } = scoreHackathon(base, DEFAULT_PREFERENCES, NOW);
  return {
    ...base,
    _id: "arrival",
    _creationTime: 0,
    dedupeKey: "arrival",
    name: "Northern Lights AI Build Week",
    url: "#",
    tagline: "Ship an AI tool in a week. Any stack, fully online.",
    sources: [{ site: "devpost", url: "#" }],
    prizeSummary: "$20,000 in prizes",
    themes: ["AI", "Open-ended"],
    firstSeenAt: NOW + 4000,
    lastSeenAt: NOW,
    enrichedAt: NOW,
    score,
    scoreReasons: reasons,
  };
})();

const run = (
  source: string,
  kind: string,
  mins: number,
  extra: object = {},
) => ({
  _id: `${source}${mins}`,
  source,
  kind,
  status: "ok",
  startedAt: NOW - mins * 60_000,
  finishedAt: NOW - mins * 60_000 + 20_000,
  ...extra,
});

export const responses: Record<string, unknown> = {
  "hackathons:list": hackathons,
  "hackathons:viewerState": { lastSeenAt: NOW - 2 * 3_600_000 },
  "scrapeState:status": {
    runs: [
      // The latest scan: two listing pages, then one rules page. It is older
      // than the "Scan now" cooldown, so the first press runs a scan.
      run("starfieldlabs.ai", "enrich", 14, { note: "Dark Factory Hackathon" }),
      run("dorahacks", "listing", 14.4, { found: 8, inserted: 1 }),
      run("devpost", "listing", 14.8, { found: 24, inserted: 2 }),
      // Earlier scheduled scans.
      run("devfolio", "listing", 254, { found: 24, inserted: 21 }),
      run("luma", "listing", 254.4, { found: 4, inserted: 4 }),
      run("mlh", "listing", 494, { found: 48, inserted: 48 }),
    ],
    creditsUsed: 120,
    creditBudget: 900,
    sources: [
      "Devpost",
      "MLH",
      "Luma",
      "Devfolio",
      "DoraHacks",
      "lablab.ai",
    ].map((label) => ({ id: label, label })),
    firecrawlReady: true,
    supermemoryReady: true,
  },
  "preferences:get": { ...DEFAULT_PREFERENCES, saved: true },
  "memory:learned": {
    ready: true,
    lines: [
      "Prefers open-ended AI and agent hackathons",
      "Avoids events locked to a sponsor's platform",
      "Wants at least a week to build",
    ],
  },
  "alerts:mine": { email: null, ready: true },
  "calendar:myFeed": null,
};
