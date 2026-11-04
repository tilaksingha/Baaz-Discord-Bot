# Changelog — 2026-11-03 P4.6 Playlist Additions

**Date:** 2026-11-03  
**Batch / phase:** P4.6 — Playlist / PMIX Enhancements  
**Type of change:** feature  
**Objective:** Implement three playlist expansion commands: addcurrent, addqueue, addplaylist. Reuse existing playlist manager and database model. Preserve existing playlist behavior and live queue.

## Files modified

**Modified:**
- `src/utils/playlistManager.js` — Added `addSongs(guildId, name, songs)` function for bulk song addition with URL+title duplicate detection

**Created:**
- `src/commands/Playlist/addcurrent.js` — Add currently playing track to a playlist (prefix + slash)
- `src/commands/Playlist/addqueue.js` — Add current queue to a playlist (prefix + slash), live queue unchanged
- `src/commands/Playlist/addplaylist.js` — Add tracks from external playlist URL to a playlist (prefix + slash)
- `tests/playlist.additions.test.js` — 25 focused offline tests

## Changes made

- Added `addSongs()` to `playlistManager.js`: bulk adds songs to a playlist, skips duplicates by URL (case-insensitive) or URL+title combination, returns `{added, skipped, total, error}`
- `addcurrent`: Gets `player.current` from Riffy, adds `{title, url}` to specified playlist. Errors if no player or no current track
- `addqueue`: Collects `player.current` + all `player.queue` tracks (BAAZ convention: they are separate), adds to specified playlist. Live queue is never mutated
- `addplaylist`: Detects Spotify URLs via `spotifyPlaylistId()`, resolves via `convertSpotifyCollection()` or `resolveWithFallback()` for non-Spotify URLs, adds all resolved tracks to destination playlist. Track order preserved
- All three commands follow BAAZ's dual-command pattern (prefix `execute` + slash `data`/`slashRun`)
- 3 new slash commands added (88→91/100, 9 slots remaining)

## Existing behavior preserved

- All existing playlist commands (addsong, createplaylist, deleteplaylist, listsongs, playlistimport, playlistmove, pmix, removesong) unchanged
- Music playback and queue behavior unchanged (addqueue is read-only on the live queue)
- Database schema unchanged (no model modifications)
- Prefix/slash command routing unchanged
- Component routing unchanged

## Tests executed

- `node --test tests/playlist.additions.test.js` — 25 passing, 0 failures
- `npm test` (full suite) — 360 passing, 0 failures (335 original + 25 new)

## Exact test results

**playlist.additions.test.js:** 25 passing, 0 failures
**Full npm test:** 360 passing, 0 failures, 0 cancelled, 0 skipped

## Known limitations

- No per-user playlist ownership model (playlists are guild-scoped, consistent with existing design)
- No existing track capacity limit in the playlist schema (additions are not capped beyond MongoDB document size)
- Spotify playlist resolution requires Spotify API access (uses fallback credentials from `lavalink.js`)
- Single-track URLs resolved via `resolveWithFallback()` return one track (not rejected as "not a playlist")

## Live testing required

No — all tests are offline with mocked discord.js and Mongoose. Live Discord testing would require bot token and Lavalink connectivity.

## Next steps

- Update `MASTER_ROADMAP.md` P4.6 status from "Planned" to "Implemented" (partial — phase complete for the three approved commands)
- Consider adding per-user playlists as a future extension (separate from guild-scoped playlists)
