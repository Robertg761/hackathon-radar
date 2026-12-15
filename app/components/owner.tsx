"use client";

import { useQuery } from "convex/react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";

const STORAGE_KEY = "hackathon-radar-owner-key";

type Owner = { ownerKey?: string; isOwner: boolean; locked: boolean };
const OwnerContext = createContext<Owner>({ isOwner: true, locked: false });

/**
 * Reads the owner key once from ?key=..., remembers it in this browser, and
 * strips it from the address bar. Visitors without it get a read-only view.
 */
export function OwnerProvider({ children }: { children: ReactNode }) {
  const [ownerKey, setOwnerKey] = useState<string | undefined>(undefined);
  useEffect(() => {
    const url = new URL(window.location.href);
    const fromUrl = url.searchParams.get("key");
    if (fromUrl) {
      localStorage.setItem(STORAGE_KEY, fromUrl);
      url.searchParams.delete("key");
      window.history.replaceState(null, "", url.toString());
    }
    const saved = fromUrl ?? localStorage.getItem(STORAGE_KEY) ?? undefined;
    if (saved) queueMicrotask(() => setOwnerKey(saved));
  }, []);
  const isOwner = useQuery(api.hackathons.checkOwner, { ownerKey }) ?? false;
  const viewer = useQuery(api.hackathons.viewerState);
  return (
    <OwnerContext.Provider value={{ ownerKey, isOwner, locked: viewer?.locked ?? false }}>
      {children}
    </OwnerContext.Provider>
  );
}

export function useOwner() {
  return useContext(OwnerContext);
}
