"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { buildSeed, SEED_VERSION } from "./seed";
import { clearPhotos } from "./photos";
import type { AppState, Audit, Property, User } from "./types";

/**
 * Pilot data store. Everything lives in this browser (localStorage for records,
 * IndexedDB for photos), so the app runs with npm install and npm run dev.
 * Supabase replaces this layer in the next step.
 */

const KEY = "stayvista-pilot-state";

interface StoreValue {
  state: AppState;
  ready: boolean;
  update: (fn: (s: AppState) => AppState) => void;
  reset: () => Promise<void>;
  me: User | null;
  property: (id: string) => Property | undefined;
  audit: (id: string) => Audit | undefined;
  user: (id?: string) => User | undefined;
}

const StoreContext = createContext<StoreValue | null>(null);

function load(): AppState {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (parsed.version === SEED_VERSION) return parsed;
    }
  } catch {
    // fall through to a fresh seed
  }
  return buildSeed();
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => buildSeed());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setState(load());
    setReady(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue) setState(JSON.parse(e.newValue) as AppState);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // storage full or unavailable: keep working in memory
    }
  }, [state, ready]);

  const update = useCallback((fn: (s: AppState) => AppState) => setState((s) => fn(s)), []);

  const reset = useCallback(async () => {
    await clearPhotos();
    const fresh = buildSeed();
    setState((s) => ({ ...fresh, currentUserId: s.currentUserId }));
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      state,
      ready,
      update,
      reset,
      me: state.users.find((u) => u.id === state.currentUserId) ?? null,
      property: (id) => state.properties.find((p) => p.id === id),
      audit: (id) => state.audits.find((a) => a.id === id),
      user: (id) => (id ? state.users.find((u) => u.id === id) : undefined),
    }),
    [state, ready, update, reset],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
