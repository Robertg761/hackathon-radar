import { v } from "convex/values";

// Each browser makes a random id and keeps it in localStorage. No login:
// the id only separates one visitor's likes, preferences and taste from
// another's.
export const visitorIdArg = v.string();

export function checkVisitorId(id: string) {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) throw new Error("Invalid visitor id");
  return id;
}
