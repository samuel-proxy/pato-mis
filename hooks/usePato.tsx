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
import { createClient } from "@/lib/supabase/client";
import { resolveAppUser } from "@/services/authService";
import { loadAppData } from "@/services/appDataService";
import type { User } from "@/types/user";

export interface PatoValue {
  db: DB | null;
  ready: boolean;
  user: User | null;
  msg: string;
  setMsg: (message: string) => void;
  refresh: () => Promise<void>;
  logout: () => Promise<boolean>;
}

const PatoContext = createContext<PatoValue | null>(null);

export function PatoProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DB | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState("");
  const [dbError, setDbError] = useState("");
  const userRef = useRef<User | null>(null);
  const loadRequest = useRef(0);

  const refresh = useCallback(async () => {
    const currentUser = userRef.current;
    if (!currentUser) return;
    const request = ++loadRequest.current;
    setDbError("");
    try {
      const currentDb = await loadAppData(createClient(), currentUser);
      if (request === loadRequest.current) setDb(currentDb);
    } catch {
      if (request === loadRequest.current) {
        setDb(null);
        setDbError("We couldn't load your account data. Try again or contact your administrator.");
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    let authRequest = 0;
    const supabase = createClient();

    const syncUser = async (authUser: Parameters<typeof resolveAppUser>[1] | null) => {
      const request = ++authRequest;
      loadRequest.current += 1;
      setReady(false);
      setDb(null);
      setDbError("");
      userRef.current = null;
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
        setReady(true);
        return;
      }

      setUser(result.user);
      userRef.current = result.user;
      try {
        const appData = await loadAppData(supabase, result.user);
        if (!active || request !== authRequest) return;
        setDb(appData);
      } catch {
        if (!active || request !== authRequest) return;
        setDbError("We couldn't load your account data. Try again or contact your administrator.");
      } finally {
        if (active && request === authRequest) setReady(true);
      }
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

  const logout = useCallback(async () => {
    const { error } = await createClient().auth.signOut();
    if (error) {
      setMsg("Unable to sign out. Please try again.");
      return false;
    }
    userRef.current = null;
    setUser(null);
    setDb(null);
    setDbError("");
    return true;
  }, []);

  return (
    <PatoContext.Provider value={{ db, ready, user, msg, setMsg, refresh, logout }}>
      {ready && user && dbError ? (
        <main className="mx-auto max-w-3xl p-6">
          <div role="alert" className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-900">
            <p>{dbError}</p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="mt-3 rounded border border-red-400 px-3 py-1.5 font-medium hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        </main>
      ) : (
        children
      )}
    </PatoContext.Provider>
  );
}

export function usePato(): PatoValue {
  const ctx = useContext(PatoContext);
  if (!ctx) throw new Error("usePato must be used inside <PatoProvider>.");
  return ctx;
}
