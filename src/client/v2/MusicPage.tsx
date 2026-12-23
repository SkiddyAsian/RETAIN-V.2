import { useState } from "react";
import { spotifyEmbed } from "../../domain/spotify";
import { usePrefs } from "./prefs";

const PRESETS = [
  { label: "Focus", url: "https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ" },
  { label: "Hype", url: "https://open.spotify.com/playlist/37i9dQZF1DX76Wlfdnj7AP" },
  { label: "Top hits", url: "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M" },
];

export function MusicPage() {
  const { prefs, update } = usePrefs();
  const [draft, setDraft] = useState(prefs.spotifyUrl);
  const [error, setError] = useState("");

  function save(value: string) {
    const next = spotifyEmbed(value);
    if (!next) {
      setError("Paste a Spotify playlist, album, track, or artist link.");
      return;
    }
    update({ spotifyUrl: next.embedUrl.replace("/embed/", "/"), spotifyPlayer: true });
    setDraft(next.embedUrl.replace("/embed/", "/"));
    setError("");
  }

  return (
    <div className="space-y-4" data-testid="music-page">
      <header>
        <p className="v2-eyebrow text-[11px] font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">Music</p>
        <h1 className="mt-1 font-display text-3xl text-ink">Your <span className="v2-gold-text">playlist</span></h1>
      </header>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); save(draft); }}>
        <input className="v2-field min-w-0 flex-1" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Paste a Spotify link" aria-label="Spotify link" />
        <button type="submit" className="rounded-full bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#0a0a0a]">Save link</button>
      </form>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <button key={preset.label} type="button" className="rounded-full border border-[#D4AF37]/60 px-3 py-1 text-xs font-semibold text-[#D4AF37]" onClick={() => save(preset.url)}>
            {preset.label}
          </button>
        ))}
      </div>
      <div id="music-stage" className="min-h-[24rem] overflow-hidden rounded-2xl border border-[#D4AF37]/40 bg-[#0a0a0a]" />
    </div>
  );
}
