# BAAZ Private Production Lavalink v4

A secure, maintainable, documented Lavalink v4 audio node for the BAAZ Discord
bot. Intended for deployment on Pterodactyl. This project contains **only** the
Lavalink server configuration, startup scripts, and documentation — it does **not**
contain the Lavalink server binary, plugin JARs, or any secrets.

> **Status:** Phase 1 foundation only. Configuration files and scripts are in
> place; the server has not been run against a live Lavalink runtime, Discord,
> or audio provider. Offline static checks have been performed where possible.

---

## Project structure

| Path | Purpose |
|------|---------|
| `Lavalink.jar` | Lavalink server binary (you provide; download from official releases) |
| `application.yml.example` | Configuration template — copy to `application.yml` and fill in secrets |
| `start.sh` | Startup helper with env-var validation and Java checks |
| `.gitignore` | Excludes JARs, plugin JARs, logs, secrets, heap dumps |
| `plugins/` | Directory Lavalink loads plugin JARs from (gitignored) |
| `logs/` | Rotated log output (gitignored) |

---

## Verified versions (upstream-checked)

| Component | Version | Upstream reference | Notes |
|-----------|---------|-------------------|-------|
| Lavalink server | **4.2.2** | https://github.com/lavalink-devs/Lavalink/releases/tag/4.2.2 | Latest stable v4 release |
| Java runtime | **17+** (21 recommended) | https://adoptium.net/ | Java 21 used in prior BAAZ env |
| YouTube source plugin | **1.18.2** | https://github.com/lavalink-devs/youtube-source/releases/tag/1.18.2 | Replaces deprecated built-in YouTube source |
| LavaSrc plugin | **4.8.3 (proposed)** | https://github.com/topi314/LavaSrc/releases/tag/4.8.3 | Spotify/Apple Music/Deezer metadata + resolution; upgrade from 4.3.0 pending review |

### YouTube clients supported by youtube-source 1.18.2

`WEB`, `WEB_REMIX`, `ANDROID_MUSIC`, `TVHTML5_SIMPLY`, `ANDROID_VR`, `WEB_EMBEDDED_PLAYER`

> **Removed / not used:** `TVHTML5EMBEDDED` was removed in youtube-source 1.18.2. `TVHTML5` fails to resolve on this host (upstream issue lavalink-devs/youtube-source#226) and is omitted. `MUSIC` and `WEBEMBEDDED` identifiers are superseded by `WEB_REMIX` and `WEB_EMBEDDED_PLAYER` respectively (confirmed in hosted startup logs). Client availability is NOT a guarantee of playback.

### Important compatibility notes

- **Built-in YouTube source is deprecated** in Lavalink v4 and receives no further updates. It is disabled (`youtube: false`) in `application.yml.example`; the `youtube-source` plugin provides YouTube instead.
- **Java 17 or higher is required** for Lavalink v4. Java 21 is recommended for G1GC and virtual-thread benefits.
- **Spotify:** LavaSrc resolves Spotify track metadata to another supported source (typically YouTube). It does **not** play protected Spotify audio directly, and does not circumvent DRM.
- **OAuth:** YouTube clients may require periodic token refresh; OAuth does not guarantee uninterrupted playback. Monitor for source-resolution failures.

---

## Pterodactyl deployment architecture

```
+-------------------+      HTTP/WS (password-auth)      +---------------------+
|  BAAZ Discord bot | <================================> |  Lavalink v4 node   |
|  (Riffy client)   |      port: $LAVALINK_PORT          |  (this project)     |
+-------------------+                                    +---------------------+
                                                                  |
                                                                  v
                                                        Pterodactyl container
                                                        (allocated port + RAM)
```

### Pterodactyl setup steps

1. **Create a new server** in Pterodactyl (Java/other egg, or a plain "startup command" egg).
2. **Allocate resources:** Set memory (e.g. 1024 MB) and CPU. Choose a port allocation — note the external port mapped to the container's internal port.
3. **Upload files:** Place `Lavalink.jar` (from official releases) and `start.sh` in the server's file manager. Copy `application.yml.example` → `application.yml` and fill in `LAVALINK_PASSWORD` (all other values can remain as defaults or be overridden by env vars).
4. **Set environment variables** (Pterodactyl → Variables):
   - `LAVALINK_PASSWORD` — **Required.** Strong password, generated at deploy time (never hardcoded).
   - `LAVALINK_PORT` — The internal port Lavalink binds to (default `2333`).
   - `LAVALINK_BIND_ADDRESS` — `0.0.0.0` to accept container-internal traffic; `127.0.0.1` only if bot and node share the container.
   - `LAVALINK_CORS_ORIGIN` — Restrict to your bot's known origin if possible; `*` is the example default.
   - `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` — Optional, only if using LavaSrc Spotify resolution.
   - `JAVA_OPTS` — Optional override of JVM flags (defaults: `-Xms256m -Xmx768m -XX:+UseG1GC ...`).
5. **Startup command:** `bash start.sh`
6. **BAAZ bot config:** Point `lavalink.nodes` in BAAZ's `src/config/config.js` at this node's host/port, using the same `LAVALINK_PASSWORD`.

### Memory sizing

`-Xmx` should be set below the container's memory limit to leave headroom for the JVM off-heap and container overhead. The default `-Xmx768m` assumes a 1 GB allocation; reduce proportionally for smaller allocations (e.g. `-Xmx512m` for 768 MB).

---

## Security controls

| Control | Implementation |
|---------|----------------|
| **Authentication** | `server.password` sourced from `LAVALINK_PASSWORD` env var — never hardcoded. Validate fail-fast in `start.sh` if missing or equal to placeholder. |
| **No secrets in source** | `application.yml.example` contains placeholders only. `application.yml`, `.env`, `secrets.yml` are all gitignored. |
| **Bind address control** | `server.address` configurable via `LAVALINK_BIND_ADDRESS`; default `0.0.0.0` for container networking, restrict to `127.0.0.1` for same-host deployments. |
| **CORS restriction** | `server.cors.allowed-origin` configurable via `LAVALINK_CORS_ORIGIN`; methods limited to GET/OPTIONS. |
| **HTTP source caution** | `http: true` is documented with a warning: exposing HTTP without a reverse proxy can leak the server IP. Disable if not needed. |
| **Endpoint privacy** | The Lavalink REST/WebSocket endpoint is **private**. No reverse proxy, public DNS, or internet exposure is configured or recommended in this batch. |
| **No credentials in logs** | Log levels default to INFO; passwords/tokens are not logged. |

### TLS / networking

- This batch does **not** assume a reverse proxy or firewall feature exists on the host.
- If the Lavalink node is reachable from the public internet, place it behind a reverse proxy (e.g. Nginx, Cloudflare Tunnel) terminating TLS, and restrict the upstream to the bot's IP.
- If bot and node share the same Pterodactyl container or private network, bind to `127.0.0.1` or the private interface and do not open the port publicly.
- Lavalink's built-in server is HTTP-only; TLS termination must be handled by the proxy/host if required.

---

## Health checks

Lavalink exposes:
- `GET /version` — returns server version (no auth required). Use for **liveness** checks: confirms the process is up.
- `GET /v4/players` / `GET /v4/stats` — require the `Authorization` header with the password sent directly (no `Bearer` or `Basic` prefix): `Authorization: <password>`. Use for **readiness** checks: confirms the node can answer authenticated requests.

> **Distinction:** A successful `/version` response means the JVM is up, **not** that audio playback or source resolution works. Confirm playback separately by having the bot issue a play request and observing `trackStart` / no `trackException`.

Suggested Pterodactyl health-check command (if your egg supports it):
```
curl -sf http://127.0.0.1:${LAVALINK_PORT:-2333}/version
```
Authenticated example (do not paste your password into chat or logs):
```
curl -sf -H "Authorization: <LAVALINK_PASSWORD>" http://127.0.0.1:${LAVALINK_PORT:-2333}/v4/stats
```

---

## Restart, recovery, and bounded resource usage

### Restart procedure
1. Stop the server in Pterodactyl.
2. (Optional) Replace `Lavalink.jar` with a newer release.
3. Start the server. Lavalink reloads `application.yml` on startup; no in-memory state persists across restarts (queue/player state lives in the bot, not the node).

### Bounded resources
- JVM heap is bounded by `-Xms`/`-Xmx` in `JAVA_OPTS` (default `-Xmx768m`).
- Lavalink does not auto-scale; a single node has a finite concurrent-player limit. Monitor `players` count via `/v4/stats`.

### Log rotation
- `logging.file.max-size: 10MB` and `max-history: 30` are set in `application.yml.example` (Spring Boot `Logback` rolling policy).
- Pterodactyl also captures `stdout`/`stderr` to container logs subject to the host's log-retention policy.

---

## Plugin compatibility and safe upgrade/rollback

### Upgrade procedure (Lavalink server)
1. Download the new `Lavalink.jar` from https://github.com/lavalink-devs/Lavalink/releases.
2. Stop the node in Pterodactyl.
3. Back up the current `Lavalink.jar` (e.g. rename to `Lavalink.jar.<old-version>.bak`).
4. Place the new JAR as `Lavalink.jar`.
5. Review the release changelog for breaking config changes (e.g. v4.0.0 removed `/v3` endpoints and `resumeKey`; v4.2.0 added DAVE).
6. Start the node and verify `/version` and a test play.

### Rollback procedure
1. Stop the node.
2. Restore the backed-up `Lavalink.jar.<old-version>.bak` as `Lavalink.jar`.
3. Start the node. Confirm previous behavior returns.

### Plugin upgrade
- Edit `application.yml` to bump plugin dependency versions.
- Restart the node; Lavalink downloads and loads the new plugin JARs automatically.
- Plugin JARs are stored in `plugins/` (gitignored); remove a plugin JAR and restart to downgrade/disable.

> **Never claim high availability from a single node.** This project deploys one Lavalink node. A future secondary node can be added to BAAZ's `lavalink.nodes` list for failover; Riffy (the BAZZ client library) already supports node failover across multiple configured nodes.

---

## Monitoring (observability)

| What to watch | Where / how |
|---------------|-------------|
| Memory pressure | JVM `-XX:+HeapDumpOnOutOfMemoryError` + container memory metrics |
| Node health | `GET /version` (liveness), authenticated `GET /v4/stats` (readiness) |
| Failed source resolution | Lavalink logs at `lavalink.plugins.youtube` / `lavalink.plugins.lavasrc` level |
| Playback exceptions | `trackException` / `trackStuck` events from Riffy on the bot side |
| Repeated reconnects | `nodeDisconnect` / `nodeReconnect` events from Riffy |

No custom dashboard or monitoring platform is included in this batch (out of scope).

---

## Audio source configuration

### YouTube
Provided by `youtube-source` plugin 1.18.2. Configured clients: `WEB`, `WEB_REMIX`, `ANDROID_MUSIC`, `TVHTML5_SIMPLY`, `ANDROID_VR`, `WEB_EMBEDDED_PLAYER`. Built-in core YouTube source is disabled.

### Spotify / Apple Music / Deezer (via LavaSrc)
LavaSrc resolves metadata and maps tracks to another supported source (default providers: `ytsearch`, `ytmsearch`, `scsearch` against ISRC/title). Spotify playback is **not** direct; protected Spotify audio is not accessed.

> No DRM circumvention, credential theft, or access-control bypass is implemented or encouraged.

---

## Validation performed (Phase 1, offline only)

- [x] Folder located: `New Private Production LavaLink Source` (was empty; foundation created)
- [x] Upstream versions verified: Lavalink 4.2.2, YouTube plugin 1.18.2, LavaSrc 4.3.0, Java 17+/21
- [x] `.gitignore` excludes JARs, plugin JARs, logs, secrets, heap dumps
- [x] `application.yml.example` contains placeholders only; no real secrets
- [x] `start.sh` validates `LAVALINK_PASSWORD`, JAR presence, and Java version ≥ 17 before launching
- [x] Config uses env-var substitution (`${VAR:default}`) throughout; fail-fast on missing password

### Not yet validated (requires host / runtime / credentials)

- [ ] Starting `Lavalink.jar` against a real Java 17+ runtime
- [ ] Plugin downloads from `maven.lavalink.dev/releases`
- [ ] Network binding on the allocated Pterodactyl port
- [ ] Authentication between BAAZ bot and Lavalink node
- [ ] YouTube / Spotify source resolution against live providers
- [ ] TLS termination via a reverse proxy (if required by the host)

---

## Highest-priority next step

Download the official `Lavalink.jar` v4.2.2 from https://github.com/lavalink-devs/Lavalink/releases/tag/4.2.2, place it in this folder, copy `application.yml.example` to `application.yml`, set `LAVALINK_PASSWORD` to a strong generated value, and run `bash start.sh` locally to confirm the node boots and answers `GET /version`. Only then proceed to Pterodactyl deployment.
