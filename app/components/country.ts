"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import { guessCountry } from "@/convex/lib/countries";
import { useVisitorId } from "./visitor";

/**
 * The visitor's country, which decides what "open to you" means on every
 * card. A first-time visitor has none saved, so one is suggested from the
 * browser's time zone (or language) and saved before the list is ranked;
 * the backend ignores the suggestion once anything is saved, so a choice
 * made in the preferences panel is never overridden.
 *
 * `settled` is false while that first suggestion is in flight. The page
 * waits for it, so nobody sees the list ranked for the wrong country first.
 */
export function useCountry() {
  const visitorId = useVisitorId();
  const prefs = useQuery(
    api.preferences.get,
    visitorId ? { visitorId } : "skip",
  );
  const suggest = useMutation(api.preferences.suggestCountry);
  // If the suggestion can't be saved, carry on with the backend's default.
  const [gaveUp, setGaveUp] = useState(false);
  const firstVisit = prefs?.saved === false && !gaveUp;
  useEffect(() => {
    if (!firstVisit || !visitorId) return;
    const country = guessCountry({
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      languages: navigator.languages,
    });
    suggest({ visitorId, country }).catch(() => setGaveUp(true));
  }, [firstVisit, visitorId, suggest]);
  const settled = prefs !== undefined && !firstVisit;
  return { country: settled ? prefs.country : undefined, settled };
}
