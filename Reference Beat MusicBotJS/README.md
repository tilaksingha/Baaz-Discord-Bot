# Beat — Discord Music Bot

> **Originally developed by [not.blaxe](https://discord.com/users/689047015665172569)**
> This project was leaked by a friend of the developer. Following the leak, **AeroX Development** has open-sourced it with the consent of the original developer.
>
> **AeroX Development:** [discord.gg/aerox](https://discord.gg/aerox)

---

## Overview

Beat is a feature-rich Discord bot built with discord.js v14, centered around high-quality music playback via Lavalink (Kazagumo/Shoukaku). It also includes giveaways, user profiles, and filters. Uses hybrid sharding for scalability and MongoDB for persistent storage.

---

## Features

- **Music** — Play from YouTube Music, Spotify, Apple Music, Deezer, and more. Full queue controls, filters, autoplay, lyrics, liked songs, 24/7 mode, now-playing cards
- **Giveaways** — Start, end, and reroll giveaways
- **User Profiles** — Badges, friends, marry, rank system, profile cards
- **Information** — Bot statistics, latency, uptime, and user information
- **Owner Tools** — Blacklist, no-prefix access, server list, reload, restart, backup

---

## Prerequisites

- Node.js v18+
- A running Lavalink server (v4 recommended)
- Discord bot token with intents: `GUILDS`, `GUILD_MEMBERS`, `GUILD_MESSAGES`, `GUILD_VOICE_STATES`, `MESSAGE_CONTENT`, `GUILD_MESSAGE_REACTIONS`

---

## Installation

```bash
git clone https://github.com/AeroXDevelopment/Beat.git
cd Beat
npm install
```

---

## Configuration

Create `src/config.json`:

```json
{
  "token": "YOUR_BOT_TOKEN",
  "prefix": "!",
  "ownerID": ["YOUR_USER_ID"],
  "color": "#HEX_COLOR",
  "nodes": [
    {
      "name": "Main",
      "url": "localhost:2333",
      "auth": "yourlavalinksecret",
      "secure": false
    }
  ],
  "spotify": {
    "clientId": "YOUR_SPOTIFY_CLIENT_ID",
    "clientSecret": "YOUR_SPOTIFY_CLIENT_SECRET"
  }
}
```

---

## Commands

### Music
| Command | Description |
|---|---|
| `play` | Play a track or playlist |
| `pause` / `resume` | Pause or resume playback |
| `skip` / `forceskip` | Skip the current track |
| `skipto` | Skip to a queue position |
| `previous` | Play the previous track |
| `stop` | Stop and clear the queue |
| `queue` | Show the queue |
| `nowplaying` | Show the current track |
| `volume` | Set playback volume |
| `loop` | Toggle loop mode |
| `shuffle` | Shuffle the queue |
| `seek` / `rewind` / `forward` | Seek controls |
| `speed` | Set playback speed |
| `remove` / `clearqueue` / `move` | Queue management |
| `lyrics` | Fetch song lyrics |
| `search` | Search interactively |
| `grab` | Send track info to DMs |
| `replay` | Restart current track |
| `sleep` | Set a sleep timer |
| `autoplay` | Toggle autoplay |
| `artistradio` | Start an artist radio |
| `similar` / `mood` | Discover related tracks |
| `history` | Recently played tracks |
| `join` / `leave` | Join or leave voice |
| `filter` | Apply audio filters |

### Liked Songs
| Command | Description |
|---|---|
| `like` / `unlike` | Like or unlike the current track |
| `likeall` | Like everything in the queue |
| `showliked` | View your liked songs |
| `playliked` | Play your liked songs |

### Configuration
| Command | Description |
|---|---|
| `setprefix` | Change server prefix |
| `ignore` | Toggle ignored channels |
| `247` | Toggle 24/7 mode |
| `source` | Set default music source |

### Giveaways
| Command | Description |
|---|---|
| `gstart` | Start a giveaway |
| `greroll` | Reroll winners |
| `gend` | End a giveaway early |

### Information
| Command | Description |
|---|---|
| `help` | Command List And Help Menu |
| `ping` | Bot Latency And WebSocket Ping |
| `stats` / `uptime` | Bot And System Statistics |
| `profile` | Custom User Profile Card |
| `invite` / `support` | Bot Invite Links And Support Server |
| `users` | Total Users And Server Counts |
| `pp` / `privacy` | View Privacy Policy And Data Practices |
| `tos` / `terms` | View Terms Of Service And Usage Guidelines |
| `feedback` / `fb` | Send Direct Feedback To The Bot Developers |
| `teaminfo` / `team` | View Bot Development Team And Credits |

### Custom Playlists
| Command | Description |
|---|---|
| `createplaylist` / `createpl` | Create A Brand New Custom Playlist |
| `deleteplaylist` / `delplaylist` | Permanently Delete One Of Your Playlists |
| `myplaylists` / `playlists` | View All Of Your Custom Playlists |
| `add2playlist` / `addtoplaylist` | Add Currently Playing Track Or Search Query To Playlist |
| `playlistremove` / `deltrack` | Remove A Specific Track From A Custom Playlist |
| `playlistinfo` / `plinfo` | View Detailed Information And Tracklist Of A Playlist |
| `playlistedit` / `pledit` | Edit Playlist Name, Privacy, Or Description |
| `loadplaylist` / `playpl` | Load And Play Tracks From A Custom Playlist |

### Spotify Integration
| Command | Description |
|---|---|
| `spotifylink` | Link Your Spotify Account Using Your Profile URL Or URI |
| `spotifyunlink` | Unlink Your Connected Spotify Account |
| `spotifyplaylists` | Display And Play Your Saved Spotify Playlists Directly |

### Filters & Equalizers
| Command | Description |
|---|---|
| `filter` | Interactive Audio Filter And Equalizer Menu |
| `resetfilter` | Clear And Reset All Active Audio Filters |
| Presets | `bassboost`, `deepbass`, `superbass`, `boost`, `flat`, `soft`, `warm`, `metal`, `oldschool`, `classical`, `electronic`, `hiphop`, `jazz`, `pop`, `reggae`, `rock`, `gaming`, `nightcore`, `vaporwave`, `bright`, `treble`, `vocals` |

### Owner
| Command | Description |
|---|---|
| `blacklist` | Blacklist A User |
| `nopaccess` | Grant Global No-Prefix Access |
| `serverlist` / `leaveserver` | Server Management Tools |
| `reload` / `restart` | Reload Commands Or Restart The Bot |
| `node` / `team` | Lavalink Node And Team Info |
| `backup` / `badge` / `branding` | Miscellaneous Owner Administration Tools |

---

## Running

```bash
# Production
npm start

# Development
npm run dev
```

---

## Credits

| | |
|---|---|
| Original Developer | [not.blaxe](https://discord.com/users/689047015665172569) |
| Open Sourced By | [AeroX Development](https://discord.gg/aerox) |

This project was originally private and was leaked by a friend of the developer. AeroX Development has open-sourced it with the full consent of not.blaxe.

**Join us:** [discord.gg/aerox](https://discord.gg/aerox)
