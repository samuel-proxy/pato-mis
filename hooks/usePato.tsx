"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { DB } from "@/lib/store";
import {
  loadDB,
  resetDB,
  saveDB,
} from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import { resolveAppUser } from "@/services/authService";
import type { User } from "@/types/user";

export interface PatoValue {
  /** The database (null until loaded on the client). */
  db: DB | null;
  /** True once the database and session have been loaded. */
  ready: boolean;
  /** The signed-in user, or null. */
  user: User | null;
  /** Last feedback message for the current screen. */
  msg: string;
  setMsg: (message: string) => void;
  /** Apply a mutation to a copy of the database and save it to localStorage. */
  update: (fn: (d: DB) => void, message?: string) => void;
  /** Save an already-mutated copy of the database (used by service actions). */
  commit: (copy: DB, message?: string) => void;
  /**
   * Run a service function on a copy of the database and commit it.
   * Returns false (and shows the refusal message) when the service throws.
   */
  run: (fn: (d: DB) => string) => boolean;
  /** Reload the database from localStorage. */
  refresh: () => void;
  /** Reset the database to the seeded demo data. */
  reset: () => void;
  logout: () => Promise<boolean>;
}

const PatoContext = createContext<PatoValue | null>(null);

/**
 * One provider per role area (mounted in each role layout). Auth state comes
 * from Supabase; the existing demo business data remains in localStorage.
 */
export function PatoProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DB | null>(() =>
    typeof window === "undefined" ? null : loadDB()
  );
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState("");
  const dbRef = useRef<DB | null>(db);

  useEffect(() => {
    let active = true;
    let authRequest = 0;

    const supabase = createClient();
    const syncUser = async (authUser: Parameters<typeof resolveAppUser>[1] | null) => {
      const request = ++authRequest;
      if (!authUser) {
        if (active && request === authRequest) {
          setUser(null);
          setReady(true);
        }
        return;
      }

      const result = await resolveAppUser(supabase, authUser);
      if (!active || request !== authRequest) return;
      if ("error" in result) {
        setUser(null);
        setMsg(result.error);
      } else {
        setUser(result.user);
      }
      setReady(true);
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncUser(session?.user ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const commit = useCallback((copy: DB, message?: string) => {
    dbRef.current = copy;
    saveDB(copy);
    setDb(copy);
    if (message) setMsg(message);
  }, []);

  const run = useCallback(
    (fn: (d: DB) => string): boolean => {
      const current = dbRef.current;
      if (!current) return false;
      try {
        const copy: DB = JSON.parse(JSON.stringify(current));
        const message = fn(copy);
        commit(copy, message);
        return true;
      } catch (e) {
        setMsg(e instanceof Error ? e.message : "Something went wrong.");
        return false;
      }
    },
    [commit]
  );

  const update = useCallback(
    (fn: (d: DB) => void, message?: string) => {
      const current = dbRef.current;
      if (!current) return;
      const copy: DB = JSON.parse(JSON.stringify(current));
      fn(copy);
      commit(copy, message);
    },
    [commit]
  );

  const refresh = useCallback(() => {
    const freshDB = loadDB();
    dbRef.current = freshDB;
    setDb(freshDB);
  }, []);

  const reset = useCallback(() => {
    const d = resetDB();
    dbRef.current = d;
    setDb(d);
    setMsg("Demo data reset to seed data.");
  }, []);

  const logout = useCallback(async () => {
    const { error } = await createClient().auth.signOut();
    if (error) {
      setMsg(`Unable to sign out: ${error.message}`);
      return false;
    }
    setUser(null);
    return true;
  }, []);

  return (
    <PatoContext.Provider
      value={{ db, ready, user, msg, setMsg, update, commit, run, refresh, reset, logout }}
    >
      {children}
    </PatoContext.Provider>
  );
}

export function usePato(): PatoValue {
  const ctx = useContext(PatoContext);
  if (!ctx) throw new Error("usePato must be used inside <PatoProvider>.");
  return ctx;
}
