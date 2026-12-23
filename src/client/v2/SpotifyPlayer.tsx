import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router";
import { ChevronDown, Music } from "lucide-react";
import { spotifyEmbed } from "../../domain/spotify";
import { usePrefs } from "./prefs";

function useDesktop() {
  const [desktop, setDesktop] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const sync = () => setDesktop(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  return desktop;
}

export function SpotifyPlayer() {
  const { prefs, update } = usePrefs();
  const location = useLocation();
  const onMusic = location.pathname === "/music";
  const desktop = useDesktop();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [dockNode, setDockNode] = useState<HTMLElement | null>(null);
  const [mobileLaunch, setMobileLaunch] = useState<HTMLElement | null>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const embed = spotifyEmbed(prefs.spotifyUrl);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!prefs.spotifyPlayer || onMusic) {
      delete root.dataset.spotify;
      return;
    }
    root.dataset.spotify = open ? "open" : "mini";
    return () => {
      delete root.dataset.spotify;
    };
  }, [open, onMusic, prefs.spotifyPlayer]);

  useLayoutEffect(() => {
    setDockNode(document.getElementById("spotify-dock"));
    setMobileLaunch(document.getElementById("spotify-mobile-launch"));
  }, [desktop, onMusic, prefs.spotifyPlayer, open]);

  useLayoutEffect(() => {
    if (!onMusic) {
      if (!open) {
        setBox(null);
        return;
      }
      const dockId = desktop ? "spotify-dock" : "spotify-mobile-dock";
      const measureDock = () => {
        const dock = document.getElementById(dockId);
        const player = playerRef.current;
        if (!dock) return;
        if (player) dock.style.height = `${Math.max(player.scrollHeight, 48)}px`;
        const rect = dock.getBoundingClientRect();
        const width = Math.min(rect.width || window.innerWidth - 16, window.innerWidth - 16);
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
        setBox({ top: rect.top, left, width, height: Math.max(rect.height, player?.scrollHeight ?? 48) });
      };
      measureDock();
      const timer = window.setTimeout(measureDock, 50);
      window.addEventListener("resize", measureDock);
      window.addEventListener("scroll", measureDock, true);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener("resize", measureDock);
        window.removeEventListener("scroll", measureDock, true);
        const dock = document.getElementById(dockId);
        if (dock) dock.style.height = "";
      };
    }
    const measure = () => {
      const stage = document.getElementById("music-stage");
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      setBox({ top: rect.top, left: rect.left, width: rect.width, height: Math.max(rect.height, 384) });
    };
    measure();
    const timer = window.setTimeout(measure, 50);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [onMusic, desktop, open]);

  if (!prefs.spotifyPlayer && !onMusic) return null;

  function save() {
    const next = spotifyEmbed(draft);
    if (!next) {
      setError("Paste a Spotify playlist, album, track, or artist link.");
      return;
    }
    update({ spotifyUrl: next.embedUrl.replace("/embed/", "/") });
    setEditing(false);
    setError("");
    setOpen(true);
  }

  const miniOpen = !onMusic && open;
  const parked = !miniOpen && !onMusic;
  const docked = Boolean(miniOpen && box);

  const playerClass = onMusic
    ? "z-30 overflow-hidden rounded-2xl border border-[#D4AF37]/40 bg-[#0a0a0a]"
    : parked
      ? "pointer-events-none fixed bottom-0 left-0 h-px w-px overflow-hidden opacity-0"
      : docked
        ? "fixed z-40 overflow-hidden rounded-xl border border-[#D4AF37]/50 bg-[#0a0a0a]"
        : "pointer-events-none fixed bottom-0 left-0 h-px w-px overflow-hidden opacity-0";

  const playerStyle = onMusic && box
    ? { position: "fixed" as const, top: box.top, left: box.left, width: box.width, height: box.height }
    : docked && box
      ? { top: box.top, left: box.left, width: box.width, height: box.height }
      : undefined;

  const launch = !onMusic && !open ? (
    <button
      type="button"
      className={desktop && dockNode
        ? "grid h-12 w-full place-items-center rounded-xl border border-[#D4AF37]/70 bg-[#0a0a0a] text-[#D4AF37]"
        : "grid h-9 w-9 place-items-center rounded-full border border-[#D4AF37]/70 bg-[#0a0a0a] text-[#D4AF37]"}
      aria-label="Open Spotify player"
      data-testid="spotify-launch"
      onClick={() => setOpen(true)}
    >
      <Music className="h-5 w-5" />
    </button>
  ) : null;

  return (
    <>
      <div ref={playerRef} className={playerClass} style={playerStyle} data-testid="spotify-player">
        {miniOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <p className="text-xs font-semibold text-[#D4AF37]">Spotify</p>
            <div className="flex items-center gap-2">
              <button type="button" className="text-[11px] text-muted hover:text-ink" onClick={() => { setEditing(true); setDraft(prefs.spotifyUrl); }}>Change</button>
              <button type="button" className="grid h-7 w-7 place-items-center rounded-md text-muted hover:text-ink" aria-label="Collapse Spotify player" data-testid="spotify-collapse" onClick={() => setOpen(false)}>
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}
        {miniOpen && (!embed || editing) ? (
          <form className="space-y-2 px-3 pb-3" onSubmit={(event) => { event.preventDefault(); save(); }}>
            <input className="v2-field" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Paste a Spotify link" aria-label="Spotify link" />
            {error ? <p className="text-xs text-danger">{error}</p> : null}
            <button type="submit" className="rounded-full bg-[#D4AF37] px-3 py-1 text-xs font-semibold text-[#0a0a0a]">Save link</button>
          </form>
        ) : null}
        {embed ? <iframe title="Spotify player" src={embed.embedUrl} allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" className={onMusic ? "block h-full w-full border-0" : "block h-[152px] w-full min-w-[232px] border-0"} /> : null}
      </div>
      {launch && desktop && dockNode ? createPortal(launch, dockNode) : launch && !desktop && mobileLaunch ? createPortal(launch, mobileLaunch) : launch}
    </>
  );
}
