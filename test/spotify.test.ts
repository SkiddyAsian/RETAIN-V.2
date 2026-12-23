import { describe, expect, it } from "vitest";
import { spotifyEmbed } from "../src/domain/spotify";

describe("spotify embed links", () => {
  it("parses open.spotify.com links and spotify URIs into the embed URL", () => {
    expect(spotifyEmbed("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M")?.embedUrl).toBe("https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M");
    expect(spotifyEmbed("https://open.spotify.com/intl-es/album/1A2B3C")?.embedUrl).toBe("https://open.spotify.com/embed/album/1A2B3C");
    expect(spotifyEmbed("https://open.spotify.com/embed/track/abc123")?.kind).toBe("track");
    expect(spotifyEmbed("spotify:artist:xyz789")?.embedUrl).toBe("https://open.spotify.com/embed/artist/xyz789");
  });

  it("rejects links that are not Spotify", () => {
    expect(spotifyEmbed("https://example.com/playlist/abc")).toBeNull();
    expect(spotifyEmbed("https://spotify.com/track/abc")).toBeNull();
    expect(spotifyEmbed("javascript:alert(1)")).toBeNull();
    expect(spotifyEmbed("not a link")).toBeNull();
  });
});
