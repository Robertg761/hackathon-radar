import { devpost } from "./devpost";
import { genericSource } from "./generic";
import { mlh } from "./mlh";
import type { SourceDefinition } from "./types";

/** Every site Hackathon Radar scrapes. Add new sources here. */
export const SOURCES: SourceDefinition[] = [
  devpost,
  mlh,
  genericSource({
    id: "luma",
    label: "Luma",
    url: "https://luma.com/tech",
    baseUrl: "https://luma.com",
    everyHours: 72,
    hint: "This is Luma's tech events page; most events are meetups, so mark only hackathons, buildathons and build challenges as hackathons.",
  }),
  genericSource({
    id: "devfolio",
    label: "Devfolio",
    url: "https://devfolio.co/hackathons",
    baseUrl: "https://devfolio.co",
    everyHours: 72,
    hint: "Only include hackathons that are open or upcoming, not past ones.",
  }),
  genericSource({
    id: "dorahacks",
    label: "DoraHacks",
    url: "https://dorahacks.io/hackathon",
    baseUrl: "https://dorahacks.io",
    everyHours: 72,
    waitFor: 5000,
    hint: "Listings load after the page renders; prize pools are often shown in USD.",
  }),
  genericSource({
    id: "starfield",
    label: "Starfield Labs (lablab.ai)",
    url: "https://starfieldlabs.ai/ai-hackathons",
    baseUrl: "https://starfieldlabs.ai",
    everyHours: 72,
    hint: "Skip events marked as ended.",
  }),
];

export function getSource(id: string): SourceDefinition {
  const s = SOURCES.find((s) => s.id === id);
  if (!s) throw new Error(`Unknown source: ${id}`);
  return s;
}
