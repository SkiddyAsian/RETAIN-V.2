const SPOTIFY_TYPES = ["playlist", "album", "track", "artist"] as const;
export type SpotifyKind = (typeof SPOTIFY_TYPES)[number];

export type SpotifyEmbed = { kind: SpotifyKind; id: string; embedUrl: string };

function isKind(value: string): value is SpotifyKind {
  return (SPOTIFY_TYPES as readonly string[]).includes(value);
}

/** Turns a Spotify link or URI into the official embed URL. Rejects anything that is not Spotify. */
export function spotifyEmbed(input: string): SpotifyEmbed | null {
  const raw = input.trim();
  if (!raw) return null;
  const uri = raw.match(/^spotify:(playlist|album|track|artist):([A-Za-z0-9]+)$/);
  if (uri && isKind(uri[1]!)) {
    return { kind: uri[1], id: uri[2]!, embedUrl: `https://open.spotify.com/embed/${uri[1]}/${uri[2]}` };
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "open.spotify.com") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const embedAt = parts[0] === "embed" ? 1 : parts[0]?.startsWith("intl-") ? 1 : 0;
  const kind = parts[embedAt] === "embed" ? parts[embedAt + 1] : parts[embedAt];
  const id = parts[embedAt] === "embed" ? parts[embedAt + 2] : parts[embedAt + 1];
  if (!kind || !id || !isKind(kind) || !/^[A-Za-z0-9]+$/.test(id)) return null;
  return { kind, id, embedUrl: `https://open.spotify.com/embed/${kind}/${id}` };
}
