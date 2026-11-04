# BAAZ ™

<p align="center">
  <img src="assets/readme/hero.svg" alt="BAAZ — Premium All-in-One Discord Bot" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/tilaksingha/Baaz_Bot_With_References_full"><img src="https://img.shields.io/badge/Repository-GitHub-ffffff?style=for-the-badge&logo=github&logoColor=ff3b30&color=050505" alt="Repository"/></a>
  <a href="https://discord.js.org/"><img src="https://img.shields.io/badge/discord.js-v14.26.4-ffffff?style=for-the-badge&logo=discord&logoColor=ff3b30&color=050505" alt="discord.js"/></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-18+-ffffff?style=for-the-badge&logo=node.js&logoColor=ff3b30&color=050505" alt="Node.js"/></a>
  <a href="https://www.mongodb.com/"><img src="https://img.shields.io/badge/MongoDB-Mongoose-ffffff?style=for-the-badge&logo=mongodb&logoColor=ff3b30&color=050505" alt="MongoDB"/></a>
  <img src="https://img.shields.io/badge/Tests-431%20passing-ffffff?style=for-the-badge&color=050505" alt="Tests"/>
  <img src="https://img.shields.io/badge/Phase-P4.8%20Completed-ffffff?style=for-the-badge&color=050505" alt="Phase"/>
</p>

<p align="center">
  BAaz ™ — a premium, self-hosted, all-in-one Discord bot built with Node.js and discord.js. Rebranded from Elyxa Music, BAAZ delivers music playback, moderation, verification, ticketing, automations, logging, and more — with a focus on reliability, owner-controlled logging, and clean slash-command design.
</p>

---

<img src="assets/readme/divider.svg" alt="Divider" width="100%" />

## About BAAZ

BAAZ is a multipurpose Discord bot designed for servers that need robust music playback, moderation, verification, and community automation in a single package. Built on discord.js v14 with Riffy/Lavalink audio nodes and Mongoose persistence, BAAZ emphasizes:

- **Reliability** — player recovery, connection verification, playback failover, and self-healing voice connections.
- **Owner-controlled logging** — four public webhook log categories (shard, error, join, leave) with deduplication, token redaction, and per-URL failure isolation.
- **Clean command design** — 91 of 100 global slash-command slots used; new commands consolidated under subcommands to preserve capacity.
- **No proprietary lock-in** — map rendering uses local OpenStreetMap tiles (no API key); translation uses a free endpoint (no API key).

BAAZ is actively maintained through documented roadmap phases. The latest completed phase is **P4.8** (NoPrefix distribution, multi-webhook logging, map repair, translation repair), with **431 tests passing and 0 failures**.

---

<img src="assets/readme/divider.svg" alt="Divider" width="100%" />

## Feature Showcase

<table>
  <tr>
    <td>
      <img src="assets/readme/icon-music.svg" alt="Music" width="48" height="48" align="middle" />
      <b>Music &amp; Playback</b>
    </td>
    <td>
      <img src="assets/readme/icon-moderation.svg" alt="Moderation" width="48" height="48" align="middle" />
      <b>Moderation</b>
    </td>
    <td>
      <img src="assets/readme/icon-automod.svg" alt="AutoMod" width="48" height="48" align="middle" />
      <b>AutoMod</b>
    </td>
  </tr>
  <tr>
    <td>Play, pause, skip, loop, shuffle, queue, volume, seek, lyrics, autoplay, 24/7 mode, forcejoin, forceplay, rejoin. Lavalink nodes with failover via Riffy, player recovery, and queue guards.</td>
    <td>Ban, kick, mute, timeout, slowmode, lock, nuke, warn, snipe, role management, hide, and more.</td>
    <td>/automod enable/disable/config, custom blword family, native Discord AutoMod (Words, Mention Spam, Profanity), 170+ test cases.</td>
  </tr>
</table>

<table>
  <tr>
    <td>
      <img src="assets/readme/icon-verification.svg" alt="Verification" width="48" height="48" align="middle" />
      <b>Verification</b>
    </td>
    <td>
      <img src="assets/readme/icon-tickets.svg" alt="Tickets" width="48" height="48" align="middle" />
      <b>Tickets</b>
    </td>
    <td>
      <img src="assets/readme/icon-giveaways.svg" alt="Giveaways" width="48" height="48" align="middle" />
      <b>Giveaways</b>
    </td>
  </tr>
  <tr>
    <td>Button and CAPTCHA verification methods, canvas CAPTCHA image generation, customizable embed panels, verification channel hygiene, append-only audit log.</td>
    <td>Ticket categories, configs, verification handlers, and ticket lifecycle commands.</td>
    <td>Giveaway start, reroll, end, and list commands with reaction-based entry.</td>
  </tr>
</table>

<table>
  <tr>
    <td>
      <img src="assets/readme/icon-welcome.svg" alt="Welcome" width="48" height="48" align="middle" />
      <b>Welcome &amp; Automations</b>
    </td>
    <td>
      <img src="assets/readme/icon-logging.svg" alt="Logging" width="48" height="48" align="middle" />
      <b>Logging</b>
    </td>
    <td>
      <img src="assets/readme/icon-map.svg" alt="Map" width="48" height="48" align="middle" />
      <b>Interactive Map</b>
    </td>
  </tr>
  <tr>
    <td>Greet/Welcome setup with custom embeds, welcome DM queue with rate limiting and circuit breaker, member join DM with opt-in and metrics.</td>
    <td>7 auto-created log channel types (message, member, voice, server, role, channel, mod), customizable embeds, leave and boost logging.</td>
    <td>Local OpenStreetMap tile rendering (no API key), zoom/pan/style buttons, author-only 5-minute collector, Standard/Topographic/Cyclosm styles, graceful fallback.</td>
  </tr>
</table>

<table>
  <tr>
    <td>
      <img src="assets/readme/icon-translate.svg" alt="Translation" width="48" height="48" align="middle" />
      <b>Translation</b>
    </td>
    <td>
      <img src="assets/readme/icon-noprefix.svg" alt="NoPrefix" width="48" height="48" align="middle" />
      <b>NoPrefix Distribution</b>
    </td>
    <td>
      <img src="assets/readme/icon-webhook.svg" alt="Webhook Logging" width="48" height="48" align="middle" />
      <b>Multi-Webhook Logs</b>
    </td>
  </tr>
  <tr>
    <td>.tr, .translate, .tl — full-text translation with paragraph/sentence chunking (≤4000 chars), default target English, reply-based translation, honest provider-outage reporting.</td>
    <td>.noprefixsend add/remove/list — owner-managed multi-channel announcement destinations, safe replacement of only the bot's own previous announcement, restart-safe registry.</td>
    <td>.shardl, .errorl, .joinl, .leavel — owner-only webhook management for four public categories, URL validation, token redaction, legacy + DB union with deduplication, per-URL failure isolation.</td>
  </tr>
</table>

---

<img src="assets/readme/divider.svg" alt="Divider" width="100%" />

## Technology Stack

<table>
  <tr>
    <td><b>Layer</b></td>
    <td><b>Technology</b></td>
    <td><b>Purpose</b></td>
  </tr>
  <tr>
    <td>Discord library</td>
    <td>discord.js v14.26.4</td>
    <td>Bot API, slash commands, components</td>
  </tr>
  <tr>
    <td>Sharding</td>
    <td>discord-hybrid-sharding v2.1.4</td>
    <td>Multi-shard bot distribution</td>
  </tr>
  <tr>
    <td>Lavalink client</td>
    <td>Riffy v1.0.11</td>
    <td>Audio node management, music playback</td>
  </tr>
  <tr>
    <td>ODM</td>
    <td>Mongoose v8.2.1</td>
    <td>MongoDB schemas and persistence</td>
  </tr>
  <tr>
    <td>Test runner</td>
    <td>node:test (built-in)</td>
    <td>431 tests, 0 failures</td>
  </tr>
  <tr>
    <td>Canvas</td>
    <td>canvas</td>
    <td>CAPTCHA image generation, static map rendering</td>
  </tr>
  <tr>
    <td>Audio</td>
    <td>play-dl, spotify-url-info</td>
    <td>Track resolution, Spotify-to-YouTube conversion</td>
  </tr>
  <tr>
    <td>Lyrics</td>
    <td>genius-lyrics, lyrics-finder</td>
    <td>Song lyrics lookup</td>
  </tr>
  <tr>
    <td>QR</td>
    <td>qrcode</td>
    <td>UPI QR display (payments)</td>
  </tr>
</table>

---

<img src="assets/readme/divider.svg" alt="Divider" width="100%" />

## Project Architecture

BAAZ is organized into focused domains:

| Domain | Contents |
|--------|----------|
| `src/commands/` | Music, Moderation, AutoMod, Filters, Fun And Games, Info, Playlist, Payments, Premium, Purge, Server, Spotify, Tickets, Verification, Owner, Automations, Config, Giveaways |
| `src/events/` | guildMemberAdd, messageCreate, interactionCreate, logging, moderation, player events, ready, tickets, verification, voice, antinuke, automations |
| `src/handlers/` | Command dispatch, slash deployment, node recovery, player lifecycle, shard logging, ticket verification |
| `src/models/` | Mongoose schemas for guild config, logging, playlists, tickets, verification, payments, greet, member join DM, NoPrefix, LogWebhook, and more |
| `src/utils/` | staticMap (OSM rendering), logWebhooks (multi-destination), noPrefixDest (registry), funapi (translate/truth-dare/geocode), loggingEngine, memberJoinQueue, automationHelpers |
| `src/structure/` | Baaz client, formatDuration, utility helpers |
| `tests/` | 431 tests covering AutoMod, music, greet, logging, map, translate, webhooks, NoPrefix, verification, payments, and more |

Configuration is environment-driven via `.env` (git-ignored) with safe defaults in `src/config/config.js`. No credentials are stored in source.

---

<img src="assets/readme/divider.svg" alt="Divider" width="100%" />

## Installation & Configuration

BAAZ is self-hosted. Clone the repository, install dependencies, and configure your own environment.

```bash
# Clone the repository
git clone https://github.com/tilaksingha/Baaz_Bot_With_References_full.git
cd Baaz_Bot_With_References_full

# Install dependencies
npm install
```

### Environment configuration

Copy the example file and fill in your own values:

```bash
cp .env.example .env
# Edit .env with your credentials
```

The `.env.example` file documents all required variable names. **Never commit real values.** Sensitive variables include:

| Variable | Description |
|----------|-------------|
| `TOKEN` | Discord bot token (required) |
| `CLIENT_ID` | Discord application client ID (slash-command deployment) |
| `MONGO_URI` | MongoDB connection string |
| `OWNER_IDS` | Comma-separated owner Discord user IDs |
| `SPOTI_ID`, `SPOTI_SECRET` | Spotify API credentials (optional integration) |
| `GIPHY_API_KEY` | Giphy API key (optional) |
| `LAVALINK_HOST_1` … `LAVALINK_PASS_4` | Lavalink node configuration (up to 4 slots) |
| Webhook URLs (`STARTUP_WEBHOOK`, `SHARD_LOG_WEBHOOK`, etc.) | Discord webhook destinations |

Start the bot:

```bash
npm start
```

Deploy slash commands:

```bash
npm run deploy-slash
```

Run the test suite:

```bash
npm test
```

---

<img src="assets/readme/divider.svg" alt="Divider" width="100%" />

## Command Overview

Commands are organized by domain. Prefix is configurable (default `.`).

| Domain | Examples |
|--------|----------|
| **Music** | play, pause, resume, skip, stop, loop, shuffle, queue, now, volume, seek, rewind, forward, remove, clear, replay, search, lyrics, autoplay, join, leave, disconnect, forcejoin, forceplay, rejoin |
| **Moderation** | ban, kick, mute, timeout, slowmode, lock, nuke, warn, unwarn, snipe, role, hide |
| **AutoMod** | /automod enable, /automod disable, /automod config, blword family |
| **Verification** | verification embed, verification status (prefix-only) |
| **Tickets** | ticket management commands |
| **Giveaways** | gstart, greroll, gend, glist |
| **Greet / Automations** | greet setup, greet message, greet test, memberjoindm enable/disable |
| **Playlist / PMIX** | pmix, addsong, createplaylist, deleteplaylist, listsongs, playlistimport, playlistmove, addsong current/queue/playlist |
| **Map** | .map / /map <place> — interactive OSM map with zoom, pan, style |
| **Translation** | .tr, .translate, .tl — full-text translation to English or target language |
| **Truth / Dare** | /truth, /dare |
| **NoPrefix (owner)** | .noprefixsend add/remove/list, .sendnoprefix |
| **Webhook logs (owner)** | .shardl, .errorl, .joinl, .leavel add/remove/list |
| **Payments** | payqr, paysetup, payid (UPI QR display only) |

### Slash-command capacity

Discord allows 100 global slash commands. BAAZ uses **91/100** (P0–P3 produced 88; P4.5 added /map, /truth, /dare → 91). P4.8 added no new top-level slash commands. **9 slots remain.** New commands should be consolidated under subcommands rather than added as top-level commands.

---

<img src="assets/readme/divider.svg" alt="Divider" width="100%" />

## Project Status

<table>
  <tr>
    <td><b>Latest completed phase</b></td>
    <td>P4.8 — NoPrefix Distribution, Multi-Webhook Logs, Map & Translate Fixes</td>
  </tr>
  <tr>
    <td><b>Test suite</b></td>
    <td>431 passing, 0 failures (full `npm test`)</td>
  </tr>
  <tr>
    <td><b>Slash commands</b></td>
    <td>91/100 registered (9 slots remaining)</td>
  </tr>
  <tr>
    <td><b>P5 — Components V2 / Container Builder</b></td>
    <td>Planned, not implemented. No P5 work has begun.</td>
  </tr>
  <tr>
    <td><b>Dashboard (web UI)</b></td>
    <td>Not implemented</td>
  </tr>
  <tr>
    <td><b>Razorpay / PayPal / NOWPayments</b></td>
    <td>Not implemented (UPI QR display only)</td>
  </tr>
  <tr>
    <td><b>Emoji sync</b></td>
    <td>Not implemented</td>
  </tr>
</table>

---

<img src="assets/readme/divider.svg" alt="Divider" width="100%" />

## Closing

BAAZ is a premium, self-hosted Discord bot built for reliability and owner control. From music playback and moderation to verification, tickets, logging, and translation, it brings production-grade features to your server — without proprietary lock-in.

<p align="center">
  <b>BAAZ ™</b> — Premium All-in-One Discord Bot<br>
  <a href="https://github.com/tilaksingha/Baaz_Bot_With_References_full">View on GitHub</a> · <a href="https://dsc.gg/rafff">Support Server</a>
</p>

---

<p align="center">
  <img src="assets/readme/divider.svg" alt="Divider" width="100%" />
  <br>
  <sub>Maintained with documented roadmap phases. P4.8 completed — 431 tests passing, 0 failures.</sub>
</p>
