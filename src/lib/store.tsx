"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BUILTIN_CHECKLISTS, checklistFor } from "./checklist";
import { clearPhotos } from "./photos";
import { loadRemoteState, persistChange, signInWithPassword } from "./remote";
import { buildSeed, SEED_VERSION } from "./seed";
import { isSupabaseConfigured, supabase } from "./supabase";
import type { AppState, Audit, Property, Question, User } from "./types";

/**
 * One store, two backends:
 * - Demo (no Supabase keys): records in localStorage, photos in IndexedDB, role picker sign-in.
 * - Supabase (both public keys set): email and password sign-in, data loaded from and saved to
 *   the StayVista tables. Every change is applied locally first, then written; a failed write
 *   shows a message and reloads from the server.
 */

const KEY = "stayvista-pilot-state";
const BUILTIN_IDS = new Set(BUILTIN_CHECKLISTS.map((c) => c.id));

export type Backend = "demo" | "supabase";

interface StoreValue {
  backend: Backend;
  state: AppState;
  ready: boolean;
  syncError: string | null;
  saving: boolean;
  update: (fn: (s: AppState) => AppState) => void;
  reset: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  me: User | null;
  property: (id: string) => Property | undefined;
  audit: (id: string) => Audit | undefined;
  user: (id?: string) => User | undefined;
  questionsFor: (audit: Audit) => Question[];
}

const StoreContext = createContext<StoreValue | null>(null);

const EMPTY: AppState = { version: 0, currentUserId: null, users: [], properties: [], checklists: [], audits: [] };

function loadDemo(): AppState {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (parsed.version === SEED_VERSION) return { ...parsed, checklists: [...BUILTIN_CHECKLISTS, ...(parsed.checklists ?? [])] };
    }
  } catch {
    // fall through to a fresh seed
  }
  return buildSeed();
}

function saveDemo(state: AppState) {
  // Bundled checklists ship with the app, so only uploaded versions are stored.
  const slim = { ...state, checklists: state.checklists.filter((c) => !BUILTIN_IDS.has(c.id)) };
  window.localStorage.setItem(KEY, JSON.stringify(slim));
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const backend: Backend = isSupabaseConfigured() ? "supabase" : "demo";
  const [state, setState] = useState<AppState>(() => (backend === "demo" ? buildSeed() : EMPTY));
  const [ready, setReady] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const ref = useRef(state);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const apply = useCallback((next: AppState) => {
    ref.current = next;
    setState(next);
  }, []);

  const reload = useCallback(async () => {
    const db = supabase();
    const { data } = await db.auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) {
      apply(EMPTY);
      return;
    }
    apply(await loadRemoteState(db, uid));
  }, [apply]);

  useEffect(() => {
    if (backend === "demo") {
      apply(loadDemo());
      setReady(true);
      const onStorage = (e: StorageEvent) => {
        if (e.key === KEY && e.newValue) apply(loadDemo());
      };
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    }
    reload()
      .catch((e: Error) => setSyncError(e.message))
      .finally(() => setReady(true));
    const { data } = supabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") apply(EMPTY);
    });
    return () => data.subscription.unsubscribe();
  }, [backend, apply, reload]);

  useEffect(() => {
    if (backend !== "demo" || !ready) return;
    try {
      saveDemo(state);
    } catch {
      // storage full or unavailable: keep working in memory
    }
  }, [backend, state, ready]);

  const update = useCallback(
    (fn: (s: AppState) => AppState) => {
      const prev = ref.current;
      const next = fn(prev);
      if (next === prev) return;
      apply(next);
      if (backend !== "supabase") return;
      setSaving(true);
      queue.current = queue.current
        .then(() => persistChange(supabase(), prev, next))
        .then(() => setSyncError(null))
        .catch(async (e: Error) => {
          setSyncError(`Couldn’t save: ${e.message}. The latest saved data has been reloaded.`);
          await reload().catch(() => undefined);
        })
        .finally(() => setSaving(false));
    },
    [apply, backend, reload],
  );

  const reset = useCallback(async () => {
    if (backend !== "demo") return;
    await clearPhotos();
    const fresh = buildSeed();
    apply({ ...fresh, currentUserId: ref.current.currentUserId });
  }, [apply, backend]);

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      await signInWithPassword(supabase(), email, password);
      await reload();
    },
    [reload],
  );

  const signOut = useCallback(async () => {
    if (backend === "supabase") {
      await queue.current.catch(() => undefined);
      await supabase().auth.signOut();
      apply(EMPTY);
    } else {
      apply({ ...ref.current, currentUserId: null });
    }
  }, [apply, backend]);

  const value = useMemo<StoreValue>(
    () => ({
      backend,
      state,
      ready,
      syncError,
      saving,
      update,
      reset,
      signInEmail,
      signOut,
      me: state.users.find((u) => u.id === state.currentUserId) ?? null,
      property: (id) => state.properties.find((p) => p.id === id),
      audit: (id) => state.audits.find((a) => a.id === id),
      user: (id) => (id ? state.users.find((u) => u.id === id) : undefined),
      questionsFor: (audit) => checklistFor(state, audit)?.questions ?? [],
    }),
    [backend, state, ready, syncError, saving, update, reset, signInEmail, signOut],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
