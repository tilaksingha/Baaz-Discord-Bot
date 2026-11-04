const Playlist = require("../models/playlist.js");

/**
 * ✅ Utility: Normalize all songs to { title, url } format
 * Converts old string-based entries to valid objects for consistency.
 */
function normalizeSongs(songs) {
  return songs.map((s) => {
    if (typeof s === "string") {
      // legacy string entry
      if (s.startsWith("http")) {
        return { title: s, url: s }; // if it’s a link, keep as both
      } else {
        return { title: s, url: "unknown" }; // if just a name, mark url unknown
      }
    }

    // already an object, fix missing fields
    return {
      title: s.title || "Unknown Title",
      url: s.url || "unknown",
    };
  });
}

module.exports = {
  /** 🎵 Create a new playlist for a guild */
  async createPlaylist(guildId, name) {
    let guildData = await Playlist.findOne({ guildId });
    if (!guildData) guildData = new Playlist({ guildId, playlists: [] });

    const exists = guildData.playlists.find(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (exists) return false;

    guildData.playlists.push({ name, songs: [] });
    await guildData.save();
    return true;
  },

  /** ➕ Add a song object { title, url } to a playlist */
  async addSong(guildId, name, song) {
    const guildData = await Playlist.findOne({ guildId });
    if (!guildData) return false;

    const playlist = guildData.playlists.find(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (!playlist) return false;

    // Normalize old entries to prevent validation errors
    playlist.songs = normalizeSongs(playlist.songs);

    // Push new song in clean format
    playlist.songs.push({
      title: song.title || "Unknown Title",
      url: song.url || "unknown",
    });

    await guildData.save().catch((err) =>
      console.warn("[playlistManager] Save error:", err)
    );

    return true;
  },

  /** ➕➕ Add multiple songs to a playlist, skipping duplicates by URL+title.
   *  Returns { added, skipped, total, error }.
   *  Duplicate detection uses a composite key of lowercase URL + lowercase title.
   */
  async addSongs(guildId, name, songs) {
    if (!Array.isArray(songs) || songs.length === 0) {
      return { added: 0, skipped: 0, total: 0, error: "noSongs" };
    }

    const guildData = await Playlist.findOne({ guildId });
    if (!guildData) return { added: 0, skipped: 0, total: 0, error: "guildNotFound" };

    const playlist = guildData.playlists.find(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (!playlist) return { added: 0, skipped: 0, total: 0, error: "playlistNotFound" };

    // Normalize old entries to prevent validation errors
    playlist.songs = normalizeSongs(playlist.songs);

    // Build sets for duplicate detection:
    //  - URL set: same URL = duplicate regardless of title
    //  - Composite key set: same URL+title = duplicate
    const songKey = (s) => `${(s.url || "unknown").toLowerCase()}|||${(s.title || "Unknown Title").toLowerCase()}`;
    const existingUrls = new Set(playlist.songs.map((s) => (s.url || "unknown").toLowerCase()));
    const existingKeys = new Set(playlist.songs.map(songKey));

    let added = 0;
    let skipped = 0;

    for (const song of songs) {
      const url = (song.url || "unknown").toLowerCase();
      const key = songKey(song);

      // Same URL = duplicate regardless of title (e.g., legacy string entries)
      if (existingUrls.has(url)) {
        skipped++;
        continue;
      }
      // Same URL+title = duplicate
      if (existingKeys.has(key)) {
        skipped++;
        continue;
      }

      playlist.songs.push({
        title: song.title || "Unknown Title",
        url: song.url || "unknown",
      });
      existingUrls.add(url);
      existingKeys.add(key);
      added++;
    }

    if (added > 0) {
      await guildData.save().catch((err) =>
        console.warn("[playlistManager] Save error:", err)
      );
    }

    return { added, skipped, total: playlist.songs.length };
  },

  /** ❌ Remove a song by name, partial title, or URL */
  async removeSong(guildId, name, songQuery) {
    const guildData = await Playlist.findOne({ guildId });
    if (!guildData) return false;

    const playlist = guildData.playlists.find(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (!playlist) return false;

    playlist.songs = normalizeSongs(playlist.songs);

    const beforeCount = playlist.songs.length;

    // Case-insensitive flexible match
    playlist.songs = playlist.songs.filter((s) => {
      const title = s.title.toLowerCase();
      const url = s.url.toLowerCase();
      const query = songQuery.toLowerCase();

      // Keep song if it does NOT match
      return (
        title !== query &&
        url !== query &&
        !title.includes(query) && // also supports partial name match
        !url.includes(query)
      );
    });

    const afterCount = playlist.songs.length;
    if (beforeCount === afterCount) return false; // nothing removed

    await guildData.save();
    return true;
  },

  /** 📜 List all songs (normalized clean data) */
  async listSongs(guildId, name) {
    const guildData = await Playlist.findOne({ guildId });
    if (!guildData) return null;

    const playlist = guildData.playlists.find(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (!playlist) return null;

    playlist.songs = normalizeSongs(playlist.songs);
    return playlist.songs;
  },

  /** 🗑️ Delete a playlist completely */
  async deletePlaylist(guildId, name) {
    const guildData = await Playlist.findOne({ guildId });
    if (!guildData) return false;

    const beforeCount = guildData.playlists.length;
    guildData.playlists = guildData.playlists.filter(
      (p) => p.name.toLowerCase() !== name.toLowerCase()
    );

    if (guildData.playlists.length === beforeCount) return false; // playlist not found

    await guildData.save();
    return true;
  },
};
