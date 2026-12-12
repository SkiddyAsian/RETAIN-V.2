import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Check, Palette } from "lucide-react";
import { THEMES, THEME_ACCENTS, type ThemeId } from "../../domain/prefs";
import { cn } from "../lib/cn";
import { usePrefs } from "./prefs";

const PAPER: Record<ThemeId, string> = { 1: "#0a0a0a", 2: "#05060d", 3: "#0d0a05", 4: "#070707", 5: "#0c0b0a", 6: "#0d0b1e" };

export function ThemeSwatch({ id, size = 22 }: { id: ThemeId; size?: number }) {
  return (
    <span className="relative inline-block shrink-0 rounded-full border border-white/15" style={{ width: size, height: size, background: PAPER[id] }}>
      <span className="absolute inset-[22%] rounded-full" style={{ background: THEME_ACCENTS[id], boxShadow: `0 0 8px ${THEME_ACCENTS[id]}` }} />
    </span>
  );
}

/** Inline row of themes, used on the Leaderboard and Production pages. */
export function ThemeChips({ className }: { className?: string }) {
  const { prefs, update } = usePrefs();
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} role="group" aria-label="Theme">
      {THEMES.map((theme) => (
        <button
          key={theme.id}
          type="button"
          title={theme.name}
          aria-label={theme.name}
          aria-pressed={prefs.theme === theme.id}
          onClick={() => update({ theme: theme.id })}
          className={cn("v2-tap rounded-full p-0.5 ring-2 transition", prefs.theme === theme.id ? "ring-[var(--g2)]" : "ring-transparent hover:ring-white/20")}
        >
          <ThemeSwatch id={theme.id} size={20} />
        </button>
      ))}
    </div>
  );
}

/** Top bar quick switcher: a palette button that opens the six themes. */
export function ThemePopover({ align = "right" }: { align?: "left" | "right" }) {
  const { prefs, update } = usePrefs();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" className="v2-icon-btn" aria-label="Switch theme" aria-expanded={open} data-testid="theme-quick" onClick={() => setOpen((value) => !value)}>
        <Palette className="h-4 w-4" />
      </button>
      {open ? (
        <div className={cn("v2-pop-menu top-11 w-64 p-2", align === "right" ? "right-0" : "left-0")} role="menu">
          <p className="v2-group-label !mt-1">Theme</p>
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              role="menuitemradio"
              aria-checked={prefs.theme === theme.id}
              onClick={() => {
                update({ theme: theme.id });
                setOpen(false);
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-ink hover:bg-white/[0.06]"
            >
              <ThemeSwatch id={theme.id} />
              <span className="min-w-0 flex-1"><span className="block truncate">{theme.name}</span><span className="block truncate text-[10px] text-muted">{theme.tagline}</span></span>
              {prefs.theme === theme.id ? <Check className="h-4 w-4 text-teal" /> : null}
            </button>
          ))}
          <Link to="/customize" onClick={() => setOpen(false)} className="mt-1 block rounded-lg border-t border-line px-2 pt-2 text-xs text-teal hover:underline">More options in Customize</Link>
        </div>
      ) : null}
    </div>
  );
}
