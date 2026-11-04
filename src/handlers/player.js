const client = require("../index");
const { EmbedBuilder } = require("discord.js");
const db = require("../models/SetupSchema");
const updateMessage = require("../handlers/setupQueue.js");
const { getGuildAppearance, resolveGuildAppearance } = require("../utils/guildAppearance.js");
const { resolveWithFallback, resolveSpotifyAutoplayTracks, shortNodeError, isSpotifyTrack, pickYouTubeEquivalent, ensurePlayerConnection, verifyPlaying, reissuePlayback, HEAL_COOLDOWN_MS, HEAL_MAX_ATTEMPTS } = require("../utils/lavalink.js");

module.exports = async (client, track) => {
  // Prevent multiple listener registration
  if (client._BaazHandlersLoaded) return;
  client._BaazHandlersLoaded = true;

  // 🟣 Self-healing voice link (long-running reliability).
  // Riffy mirrors Lavalink's state.connected onto player.connected, and flips it
  // to false when the Discord voice socket dies (shard resume, voice-region
  // move, Lavalink session loss). Historic behaviour: the player stayed dead
  // until someone manually disconnected + rejoined the bot. Here we rebuild the
  // link in place — queue, current track and filters are preserved. Cooldown +
  // bounded attempts per guild, so a flapping provider can never spin.
  const voiceHeal = new Map(); // guildId -> { at, attempts }
  const healLog = (msg) => { try { console.log(`[RECOVER] ${msg}`); } catch {} };

  client.manager.on("playerUpdate", (player) => {
    try {
      if (!player || player.connected !== false) return;
      if (client.manager.players.get(player.guildId) !== player) return; // stale ref
      if (!player.voiceChannel && !player.connection?.voiceChannel) return; // not meant to be in VC
      const rec = voiceHeal.get(player.guildId) || { at: 0, attempts: 0 };
      if (Date.now() - rec.at < HEAL_COOLDOWN_MS) return;
      if (rec.attempts >= HEAL_MAX_ATTEMPTS) return;
      rec.at = Date.now();
      rec.attempts += 1;
      voiceHeal.set(player.guildId, rec);

      ensurePlayerConnection(client, player, { attempts: 1, timeoutMs: 10000, label: "auto-heal" })
        .then(async () => {
          voiceHeal.set(player.guildId, { at: Date.now(), attempts: 0 });
          healLog(`voice link rebuilt for guild ${player.guildId}`);
          // Session may have moved: make sure Lavalink still holds the track.
          try {
            const holds = await verifyPlaying(player);
            if (holds === false) await reissuePlayback(player);
          } catch {}
        })
        .catch((err) => {
          healLog(`voice rebuild failed for guild ${player.guildId} (${rec.attempts}/${HEAL_MAX_ATTEMPTS}) — ${shortNodeError(err)}`);
        });
    } catch (err) {
      healLog(`watcher error — ${err?.message || err}`);
    }
  });

  client.manager.on("trackStart", (player) => {
    if (player) voiceHeal.delete(player.guildId); // healthy again — reset counters
  });

  // 🟣 Track End
  client.manager.on("trackEnd", async (player) => {
    try {
      await updateMessage(player, client, track);

      // Handle autoplay if enabled
      if (player.isAutoplay && player.queue.length === 0) {
        const requester = player.data.autoplayRequester;
        const identifier = player.data.autoplayIdentifier || player.current?.info?.identifier;

        if (!identifier) return;

        const title = player.current?.info?.title || "unknown";
        const author = player.current?.info?.author || "";
        const srcName = String(player.current?.info?.sourceName || "").toLowerCase();
        const srcUri = String(player.current?.info?.uri || "");
        const isSpotify = srcName === "spotify" || /spotify\.com/i.test(srcUri);

        const node = client.manager.nodeMap?.values().next().value;
        if (!node) return;

        // YouTube — original reliable path, unchanged.
        // Spotify mirrors it: best YouTube equivalent → YouTube RD mix
        // (same recommendation algorithm as YouTube autoplay).
        // All resolves fail over across nodes (one dead provider no longer kills autoplay).
        let res = null;
        let seedYtId = null;
        if (!isSpotify) {
          try {
            res = await resolveWithFallback(client, {
              query: `https://www.youtube.com/watch?v=${identifier}&list=RD${identifier}`,
              source: "ytmsearch",
              requester: requester || { id: client.user.id },
              preferredNode: node,
              label: "autoplay",
            });
          } catch (err) {
            console.error(`[AUTOPLAY] YouTube search failed:`, shortNodeError(err));
          }
        } else if (player.current) {
          try {
            const found = await resolveSpotifyAutoplayTracks(client, node, player.current, requester || { id: client.user.id });
            if (found) { res = found.res; seedYtId = found.ytId; }
          } catch (err) {
            console.error(`[AUTOPLAY] Spotify mix failed:`, shortNodeError(err));
          }
        }

        // Fallback (both sources): search by title and author
        if (!res || !res.tracks?.length) {
          const queries = [`${title} ${author}`.trim(), `${title}`.trim()].filter((q, i, a) => q && q !== "unknown" && a.indexOf(q) === i);
          for (const q of queries) {
            try {
              res = await resolveWithFallback(client, {
                query: q,
                source: "ytmsearch",
                requester: requester || { id: client.user.id },
                preferredNode: node,
                label: "autoplay-fb",
              });
              if (res?.tracks?.length) break;
            } catch (err) {
              console.error(`[AUTOPLAY] Fallback search failed:`, shortNodeError(err));
            }
          }
        }

        if (res?.tracks?.length) {
          // Filter out the current track (and the YT seed for Spotify mixes) and add a random one
          const filteredTracks = res.tracks.filter(t => t.info.identifier !== identifier && t.info.identifier !== seedYtId);
          if (filteredTracks.length > 0) {
            const nextTrack = filteredTracks[Math.floor(Math.random() * filteredTracks.length)];
            player.queue.add(nextTrack);
          }
        }
      }
    } catch (err) {
      console.log(`Error in trackEnd event: ${err}`);
    }
  });

  // 🟣 Spotify rescue: a Spotify stream that errors/stucks mid-play is
  // converted to its YouTube equivalent and queued front (one rescue per
  // track — converted tracks are tagged so a second failure skips normally).
  // Riffy internally stops+advances after this emit, so the rescued track
  // lands at the front and plays next.
  const rescueSpotifyTrack = async (player, track, kind) => {
    try {
      if (!track || !isSpotifyTrack(track)) return;
      if (track.userData?.rescuedFromSpotify) return; // already rescued once
      const title = (track.info?.title || "").trim();
      const author = (track.info?.author || "").trim();
      if (!title) return;
      const node = client.manager.nodeMap?.values().next().value;
      if (!node) return;
      const requester = track.info?.requester || { id: client.user.id };
      let res = null;
      for (const q of [`${title} by ${author}`.trim(), `${title} ${author}`.trim()].filter((x, i, a) => x.length > 2 && a.indexOf(x) === i)) {
        try {
          res = await resolveWithFallback(client, { query: q, source: "ytmsearch", requester, preferredNode: node, label: "spotify-rescue" });
          if (res?.tracks?.length) break;
        } catch (err) {
          console.error(`[RESCUE] search failed:`, shortNodeError(err));
          res = null;
        }
      }
      const pick = pickYouTubeEquivalent(res?.tracks, title, author.split(",")[0] || "", track.info?.length || 0);
      if (!pick) return;
      pick.userData = { ...(pick.userData || {}), rescuedFromSpotify: track.info.identifier };
      pick.requester = requester;
      player.queue.unshift(pick);
      try {
        const textChannelId = player.textChannel;
        const ch = textChannelId ? client.channels.cache.get(textChannelId) : null;
        await ch?.send(`<:check:1466333427304497153> | Spotify stream failed (${kind}) — playing the YouTube version of **${title}** next.`).catch(() => {});
      } catch {}
    } catch (err) {
      console.log(`Error in Spotify rescue: ${err?.message || err}`);
    }
  };

  client.manager.on("trackError", async (player, track) => {
    try {
      const t = track || player.current;
      console.error(`[STUCK] track error: ${t?.info?.title || "unknown"} — guild ${player.guildId}`);
    } catch {}
    await rescueSpotifyTrack(player, track || player.current, "error");
  });

  client.manager.on("trackStuck", async (player, track, payload) => {
    const t = track || player.current;
    try {
      console.error(`[STUCK] stalled ${payload?.thresholdMs || "?"}ms: ${t?.info?.title || "unknown"} — guild ${player.guildId}`);
    } catch {}
    await rescueSpotifyTrack(player, t, "stuck");
    // Repeat stall on the SAME track within 3 min = sick node/session, not a
    // blip: migrate once (moveTo re-sends the track at last position).
    // Audio flows Lavalink→Discord directly, so bot code cannot cause these
    // 0.5–1.5s gaps — they come from an overloaded node or a throttled
    // source stream. Migration is the bot-side remedy; a private, close-by
    // Lavalink node is the permanent fix.
    try {
      const id = t?.info?.identifier || "?";
      const now = Date.now();
      const prev = player._stuckTrack && player._stuckTrack.id === id ? player._stuckTrack : { id, times: [], migrated: false };
      prev.times = [...(prev.times || []), now].filter((x) => now - x < 180000);
      player._stuckTrack = prev;
      if (!prev.migrated && prev.times.length >= 2) {
        prev.migrated = true;
        const { migratePlayer } = require("../utils/lavalink.js");
        await migratePlayer(client, player, "stuck-repeat");
        try {
          const ch = player.textChannel ? client.channels.cache.get(player.textChannel) : null;
          await ch?.send(`<:check:1466333427304497153> | Stream kept stalling — moved playback to a healthier node.`).catch(() => {});
        } catch {}
      }
    } catch (err) {
      console.log(`Error in stuck migration: ${err?.message || err}`);
    }
  });

  // 🟣 Queue Empty
  client.manager.on("queueEnd", async (player) => {
    try {
      await updateMessage(player, client, track);

      const inviteUrl = client.config.botInviteUrl || client.config.invite;
      const supportUrl = client.config.supportServer || client.config.ssLink;

      // Per-server appearance (live member data first, audit copy + global fallback)
      const appearance = resolveGuildAppearance(client, await getGuildAppearance(player.guildId), client.guilds.cache.get(player.guildId)?.members.me);

      const embed = new EmbedBuilder()
        .setAuthor({
          name: "Baaz ™ Music Queue Finished",
          iconURL: appearance.avatar,
        })
        .setColor(client.color)
        .setDescription(
          `> The music queue has now reached its end. Staying in VC — use \`leave\` to disconnect.\n\n` +
          `> Thank you for vibing with **${appearance.name}**! 💜\n\n` +
          `> Invite Baaz ™ to more servers or join our support server to stay updated:\n\n` +
          `> [Invite Baaz ™](${inviteUrl})\n` +
          `> [Join Support Server](${supportUrl})`
        )
        .setFooter({
          text: client.config.hostingName ? `${client.config.hostingName} Hosting | Baaz ™` : "Baaz ™",
          iconURL: appearance.avatar,
        })
        .setImage(appearance.banner);

      const data = await db.findOne({ guildId: player.guildId });
      const textChannelId = player.textId || player.textChannel;
      if (data && data.channelId === textChannelId) return;

      const textChannel =
        client.channels.cache.get(textChannelId) ||
        (textChannelId ? await client.channels.fetch(textChannelId).catch(() => null) : null);

      if (!textChannel) return;

      const msg = await textChannel
        ?.send({ embeds: [embed] })
        .catch(() => null);

      if (msg) {
        player.data.message = msg;

        setTimeout(async () => {
          if (msg.deletable) {
            try {
              await msg.delete().catch(() => {});
            } catch {}
          }
        }, 10000);
      }

      // Stay in VC — the bot disconnects only via the leave/disconnect commands
      // (queue end no longer destroys the player)

    } catch (err) {
      console.log(`Error in playerEmpty event: ${err}`);
    }
  });

  // 🟣 Player Moved
  client.manager.on("playerMoved", async (player) => {
    try {
      const guild = client.guilds.cache.get(player.guildId);
      const textChannelId = player.textId || player.textChannel;
      const channel = guild?.channels?.cache.get(textChannelId) ||
        (textChannelId ? await client.channels.fetch(textChannelId).catch(() => null) : null);

      const messageId = player.data?.message;

      if (channel && messageId) {
        try {
          const message = await channel.messages.fetch(messageId);
          if (message) await message.delete().catch(() => {});
        } catch (err) {
          console.log(`Failed to delete Now Playing message: ${err}`);
        }
      }

      // Stay in VC — the bot disconnects only via the leave/disconnect commands
      // (being moved no longer destroys the player)

    } catch (err) {
      console.log(`Error in playerMoved event: ${err}`);
    }
  });
};
