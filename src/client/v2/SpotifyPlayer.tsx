import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { Music } from "lucide-react";
import { spotifyEmbed } from "../../domain/spotify";
import { usePrefs } from "./prefs";

export function SpotifyPlayer() {
  const { prefs, update } = usePrefs();
  const location = useLocation();
  const onMusic = location.pathname === "/music";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const embed = spotifyEmbed(prefs.spotifyUrl);

  useEffect(() => {
    if (!onMusic) {
      setBox(null);
      return;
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
  }, [onMusic]);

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

  return (
    <>
      <div
        className={onMusic ? "z-30 overflow-hidden rounded-2xl border border-[#D4AF37]/40 bg-[#0a0a0a]" : parked ? "pointer-events-none fixed bottom-0 left-0 h-px w-px overflow-hidden opacity-0" : "fixed bottom-24 left-3 z-40 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-[#D4AF37]/50 bg-[#0a0a0a] shadow-[0_0_28px_-8px_#D4AF37] md:bottom-6 md:left-6"}
        style={onMusic && box ? { position: "fixed", top: box.top, left: box.left, width: box.width, height: box.height } : undefined}
        data-testid="spotify-player"
      >
        {miniOpen ? (
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <p className="text-xs font-semibold text-[#D4AF37]">Spotify</p>
            <div className="flex gap-2">
              <button type="button" className="text-[11px] text-muted hover:text-ink" onClick={() => { setEditing(true); setDraft(prefs.spotifyUrl); }}>Change</button>
              <button type="button" className="text-[11px] text-muted hover:text-ink" onClick={() => setOpen(false)}>Collapse</button>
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
        {embed ? <iframe title="Spotify player" src={embed.embedUrl} allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" className={onMusic ? "block h-full w-full border-0" : "block h-20 w-full border-0"} /> : null}
      </div>
      {!onMusic && !open ? (
        <button type="button" className="fixed bottom-24 left-3 z-40 grid h-12 w-12 place-items-center rounded-full border border-[#D4AF37]/70 bg-[#0a0a0a] text-[#D4AF37] shadow-[0_0_20px_-6px_#D4AF37] md:bottom-6 md:left-6" aria-label="Open Spotify player" onClick={() => setOpen(true)}>
          <Music className="h-5 w-5" />
        </button>
      ) : null}
    </>
  );
}
