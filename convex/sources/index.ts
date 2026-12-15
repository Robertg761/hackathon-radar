import { devpost } from "./devpost";
import { mlh } from "./mlh";
import type { SourceDefinition } from "./types";

/** Every site Hackathon Radar scrapes. Add new sources here. */
export const SOURCES: SourceDefinition[] = [devpost, mlh];

export function getSource(id: string): SourceDefinition {
  const s = SOURCES.find((s) => s.id === id);
  if (!s) throw new Error(`Unknown source: ${id}`);
  return s;
}
