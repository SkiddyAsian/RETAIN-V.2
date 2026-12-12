import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_ACCENT, defaultBrand } from "../../domain/brand";
import { defaultPrefs, onAccentFor, sanitizePrefs, type Prefs } from "../../domain/prefs";
import { useAuth } from "../auth";
import { api } from "../lib/api";

const CACHE_KEY = "retain-v2-prefs";

type Ctx = {
  prefs: Prefs;
  ready: boolean;
  update: (patch: Partial<Prefs> | ((current: Prefs) => Prefs)) => void;
  animated: boolean;
};

const PrefsContext = createContext<Ctx>({ prefs: defaultPrefs(), ready: false, update: () => undefined, animated: true });

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function readCache(): Prefs {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? sanitizePrefs(JSON.parse(raw)) : defaultPrefs();
  } catch {
    return defaultPrefs();
  }
}

/** Applies a Prefs object to <html>. A user accent wins, then a manager's custom brand accent, then the theme's own accent. */
export function applyPrefs(prefs: Prefs, brandAccent: string | null) {
  const root = document.documentElement;
  root.dataset.v2 = String(prefs.theme);
  root.dataset.intensity = prefs.intensity;
  root.dataset.density = prefs.density;
  const off = !prefs.animations || reducedMotion();
  root.dataset.anim = off ? "off" : "on";
  const accent = prefs.accent ?? brandAccent;
  if (accent) {
    root.style.setProperty("--acc", accent);
    root.style.setProperty("--acc-on", onAccentFor(accent));
  } else {
    root.style.removeProperty("--acc");
    root.style.removeProperty("--acc-on");
  }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const { agent } = useAuth();
  const [prefs, setPrefs] = useState<Prefs>(readCache);
  const [ready, setReady] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const brand = agent?.brand ?? defaultBrand();
  const brandAccent = brand.accentColor && brand.accentColor.toLowerCase() !== DEFAULT_ACCENT ? brand.accentColor : null;

  useEffect(() => {
    if (!agent) return;
    let cancelled = false;
    api<{ prefs: Prefs }>("/api/v2/prefs")
      .then((result) => {
        if (cancelled) return;
        const next = sanitizePrefs(result.prefs);
        setPrefs(next);
        localStorage.setItem(CACHE_KEY, JSON.stringify(next));
      })
      .catch(() => undefined)
      .finally(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
    };
  }, [agent?.id]);

  useEffect(() => {
    applyPrefs(prefs, brandAccent);
  }, [prefs, brandAccent]);

  const update = useCallback((patch: Partial<Prefs> | ((current: Prefs) => Prefs)) => {
    setPrefs((current) => {
      const next = sanitizePrefs(typeof patch === "function" ? patch(current) : { ...current, ...patch });
      localStorage.setItem(CACHE_KEY, JSON.stringify(next));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        api("/api/v2/prefs", { method: "PUT", body: JSON.stringify(next) }).catch(() => undefined);
      }, 350);
      return next;
    });
  }, []);

  const value = useMemo<Ctx>(() => ({ prefs, ready, update, animated: prefs.animations && !reducedMotion() }), [prefs, ready, update]);
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs() {
  return useContext(PrefsContext);
}

/** Apply cached prefs before React paints so the right theme shows with no flash. */
export function bootPrefs() {
  applyPrefs(readCache(), null);
}
