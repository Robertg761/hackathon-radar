"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

const STORAGE_KEY = "hackathon-radar-visitor-id";

/**
 * Every browser gets its own anonymous id, kept in localStorage. It keys the
 * visitor's likes, dismissals, preferences and Supermemory taste. No login.
 */
const VisitorContext = createContext<string | undefined>(undefined);

export function VisitorProvider({ children }: { children: ReactNode }) {
  const [visitorId, setVisitorId] = useState<string | undefined>(undefined);
  useEffect(() => {
    let id = localStorage.getItem(STORAGE_KEY);
    if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(STORAGE_KEY, id);
    }
    const ready = id;
    queueMicrotask(() => setVisitorId(ready));
  }, []);
  return (
    <VisitorContext.Provider value={visitorId}>
      {children}
    </VisitorContext.Provider>
  );
}

/** The anonymous visitor id, or undefined for the first render. */
export function useVisitorId() {
  return useContext(VisitorContext);
}
