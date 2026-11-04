// Spotify Playlists Command
// Browse And Play Public Playlists From Connected Spotify Profile

const {
    ContainerBuilder,
    TextDisplayBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
    SeparatorBuilder,
    MessageFlags,
    PermissionsBitField,
} = require("discord.js");

const { spotifyManager } = require("../../utils/SpotifyManager.js");

module.exports = {
    name: "spotifyplaylists",
    category: "Spotify",
    aliases: ["spotify-playlists", "spplaylists", "sp-playlists"],
    cooldown: 5,
    description: "Browse And Play Your Public Spotify Playlists",

    async execute(message, args, client, prefix) {
        const url = args && args[0] ? args[0] : null;
        return this.handlePlaylists(message, client, message.author, url);
    },

    async handlePlaylists(context, client, user, profileUrlArg) {
        let profileUrl = profileUrlArg;

        if (!profileUrl) {
            const profile = client.db.spotify.get(user.id);
            if (!profile || !profile.profileUrl) {
                const container = new ContainerBuilder();

                container.addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`${client.emoji.warn || "⚠️"} **No Linked Profile**`),
                );

                container.addSeparatorComponents(new SeparatorBuilder());

                const content =
                    `**Spotify Profile Not Connected**\n\n` +
                    `**${client.emoji.cross || "❌"} Status:** Profile Required\n\n` +
                    `You Have Not Linked Your Spotify Profile Yet.\n\n` +
                    `**${client.emoji.info || "ℹ️"} Options:**\n` +
                    `• Link Your Profile: \`spotifylink <Your Profile URL>\`\n` +
                    `• View Any Public Profile: \`spotifyplaylists <Profile URL>\`\n\n` +
                    `**Connect Your Account Once To Easily Access Your Playlists Anytime!**`;

                container.addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(content),
                );
                container.addSeparatorComponents(new SeparatorBuilder());

                return this.reply(context, container);
            }
            profileUrl = profile.profileUrl;
        }

        const loadingContainer = new ContainerBuilder();
        loadingContainer.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`${client.emoji.load || "⏳"} **Loading Spotify Playlists**`),
        );
        loadingContainer.addSeparatorComponents(new SeparatorBuilder());

        loadingContainer.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`**Fetching Public Playlists From Spotify...**\n\n**Please Wait A Moment While We Fetch Your Library.**`),
        );
        loadingContainer.addSeparatorComponents(new SeparatorBuilder());

        const sentMessage = await this.reply(context, loadingContainer);

        try {
            const playlists = await spotifyManager.fetchUserPlaylists(profileUrl);

            if (!playlists || playlists.length === 0) {
                const emptyContainer = new ContainerBuilder().addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(
                        `**${client.emoji.cross || "❌"} No Public Playlists Found For This Account.**`
                    ),
                );

                return this.editReply(context, sentMessage, emptyContainer);
            }

            let currentPage = 0;
            const pageSize = 5;
            const totalPages = Math.ceil(playlists.length / pageSize);

            const buildPage = (page) => {
                const container = new ContainerBuilder();
                container.addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`${client.emoji.spotify || "🎵"} **Spotify Public Playlists** [Page ${page + 1}/${totalPages}]`),
                );
                container.addSeparatorComponents(new SeparatorBuilder());

                const start = page * pageSize;
                const pagePlaylists = playlists.slice(start, start + pageSize);

                let listText = `**Select A Playlist To Play Or View Tracks:**\n\n`;
                pagePlaylists.forEach((pl, idx) => {
                    listText += `**${start + idx + 1}.** [${pl.name}](${pl.url}) • \`${pl.trackCount} Tracks\`\n`;
                });

                container.addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(listText),
                );
                container.addSeparatorComponents(new SeparatorBuilder());

                const selectMenu = new StringSelectMenuBuilder()
                    .setCustomId("sp_select_playlist")
                    .setPlaceholder("Choose A Playlist To Play")
                    .addOptions(
                        pagePlaylists.map((pl, idx) => ({
                            label: pl.name.length > 50 ? pl.name.substring(0, 47) + "..." : pl.name,
                            description: `${pl.trackCount} Tracks • By ${pl.owner || "User"}`,
                            value: pl.id,
                            emoji: client.emoji.play || "▶️",
                        })),
                    );

                const prevBtn = new ButtonBuilder()
                    .setCustomId("sp_prev")
                    .setEmoji(client.emoji?.previous || "<:emoji_29:1454496585432961140>")
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(page === 0);

                const nextBtn = new ButtonBuilder()
                    .setCustomId("sp_next")
                    .setEmoji(client.emoji?.skip || "<:emoji_15:1454496522224795925>")
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(page >= totalPages - 1);

                const row1 = new ActionRowBuilder().addComponents(selectMenu);
                const row2 = new ActionRowBuilder().addComponents(prevBtn, nextBtn);

                return { container, rows: [row1, row2] };
            };

            const initial = buildPage(currentPage);
            const targetMsg = await this.editReply(context, sentMessage, initial.container, initial.rows);

            if (!targetMsg) return;

            const collector = targetMsg.createMessageComponentCollector({
                filter: (i) => i.user.id === user.id,
                time: 120000,
            });

            collector.on("collect", async (interaction) => {
                if (interaction.customId === "sp_prev") {
                    if (currentPage > 0) currentPage--;
                    const updated = buildPage(currentPage);
                    await interaction.update({
                        components: [updated.container, ...updated.rows],
                        flags: MessageFlags.IsComponentsV2,
                    });
                } else if (interaction.customId === "sp_next") {
                    if (currentPage < totalPages - 1) currentPage++;
                    const updated = buildPage(currentPage);
                    await interaction.update({
                        components: [updated.container, ...updated.rows],
                        flags: MessageFlags.IsComponentsV2,
                    });
                } else if (interaction.customId === "sp_select_playlist") {
                    const selectedId = interaction.values[0];
                    const selectedPl = playlists.find(p => p.id === selectedId);
                    if (!selectedPl) return;

                    await interaction.deferUpdate();
                    collector.stop("selected");
                    return this.playSpotifyPlaylist(context, client, interaction.member, selectedPl, targetMsg);
                }
            });

            collector.on("end", async (_, reason) => {
                if (reason !== "selected") {
                    const expiredContainer = new ContainerBuilder();
                    expiredContainer.addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`${client.emoji.warn || "⚠️"} **Menu Expired**`),
                    );
                    expiredContainer.addSeparatorComponents(new SeparatorBuilder());
                    expiredContainer.addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`**This Spotify Playlist Menu Has Timed Out. Please Run The Command Again.**`),
                    );
                    expiredContainer.addSeparatorComponents(new SeparatorBuilder());

                    await targetMsg.edit({
                        components: [expiredContainer],
                        flags: MessageFlags.IsComponentsV2,
                    }).catch(() => { });
                }
            });
        } catch (error) {
            console.error("[Spotify Playlists] Error:", error.message);
            const errorContainer = new ContainerBuilder();
            errorContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`${client.emoji.cross || "❌"} **Error Fetching Playlists**`),
            );
            errorContainer.addSeparatorComponents(new SeparatorBuilder());
            errorContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`**${client.emoji.cross || "❌"} An Error Occurred While Fetching Playlists From Spotify.**\n\n**Please Try Again Later.**`),
            );
            errorContainer.addSeparatorComponents(new SeparatorBuilder());

            return this.editReply(context, sentMessage, errorContainer);
        }
    },

    async playSpotifyPlaylist(context, client, member, playlist, originalMessage) {
        const voiceChannel = member?.voice?.channel;
        if (!voiceChannel) {
            const errorContainer = new ContainerBuilder();
            errorContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`${client.emoji.warn || "⚠️"} **Voice Channel Required**`),
            );
            errorContainer.addSeparatorComponents(new SeparatorBuilder());
            errorContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`**You Need To Be In A Voice Channel First.**\n\nPlease Join A Voice Channel And Try Again.`),
            );
            errorContainer.addSeparatorComponents(new SeparatorBuilder());

            return originalMessage.edit({
                components: [errorContainer],
                flags: MessageFlags.IsComponentsV2,
            });
        }

        const guild = member.guild;
        if (!guild.members.me.permissions.has([
            PermissionsBitField.Flags.Connect,
            PermissionsBitField.Flags.Speak,
        ])) {
            const permContainer = new ContainerBuilder();
            permContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`${client.emoji.warn || "⚠️"} **Missing Permissions**`),
            );
            permContainer.addSeparatorComponents(new SeparatorBuilder());
            permContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`**I Need Permission To Join And Speak In Your Voice Channel.**\n\nPlease Grant Connect And Speak Permissions.`),
            );
            permContainer.addSeparatorComponents(new SeparatorBuilder());

            return originalMessage.edit({
                components: [permContainer],
                flags: MessageFlags.IsComponentsV2,
            });
        }

        let player = client.manager.players.get(guild.id);
        if (!player) {
            try {
                player = await client.manager.createPlayer({
                    guildId: guild.id,
                    voiceId: voiceChannel.id,
                    textId: context.channel.id,
                    volume: 80,
                    deaf: true,
                });
            } catch (err) {
                console.error("[Spotify Playlists] Error Creating Player:", err.message);
            }
        }

        if (!player) {
            const failContainer = new ContainerBuilder();
            failContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`${client.emoji.cross || "❌"} **Connection Failed**`),
            );
            failContainer.addSeparatorComponents(new SeparatorBuilder());
            failContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`**Could Not Connect To Voice Channel. Please Try Again.**`),
            );
            failContainer.addSeparatorComponents(new SeparatorBuilder());

            return originalMessage.edit({
                components: [failContainer],
                flags: MessageFlags.IsComponentsV2,
            });
        }

        const loadingContainer = new ContainerBuilder();
        loadingContainer.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`${client.emoji.load || "⏳"} **Loading Playlist Tracks**`),
        );
        loadingContainer.addSeparatorComponents(new SeparatorBuilder());
        loadingContainer.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`**Loading [${playlist.name}](${playlist.url}) Into Queue...**\n\n**Fetching Track Information From Spotify.**`),
        );
        loadingContainer.addSeparatorComponents(new SeparatorBuilder());

        await originalMessage.edit({
            components: [loadingContainer],
            flags: MessageFlags.IsComponentsV2,
        });

        // Search the playlist URL directly through Kazagumo/Lavalink or fetch tracks
        try {
            const res = await player.search(playlist.url, { requester: member.user });

            if (res && res.tracks && res.tracks.length > 0) {
                for (const track of res.tracks) {
                    player.queue.add(track);
                }

                if (!player.playing && !player.paused) {
                    await player.play();
                }

                const successContainer = new ContainerBuilder();
                successContainer.addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`${client.emoji.check || "✅"} **Playlist Queued**`),
                );
                successContainer.addSeparatorComponents(new SeparatorBuilder());

                const successContent =
                    `**Added Playlist To Queue**\n\n` +
                    `**${client.emoji.music || "🎵"} Playlist:** [${playlist.name}](${playlist.url})\n` +
                    `**${client.emoji.add || "➕"} Tracks Added:** \`${res.tracks.length}\`\n` +
                    `**${client.emoji.check || "✅"} Status:** Playing In <#${voiceChannel.id}>\n\n` +
                    `**Enjoy Your Spotify Favorites!**`;

                successContainer.addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(successContent),
                );
                successContainer.addSeparatorComponents(new SeparatorBuilder());

                return originalMessage.edit({
                    components: [successContainer],
                    flags: MessageFlags.IsComponentsV2,
                });
            } else {
                // Fallback: Fetch tracks via Spotify Web API and search individually
                const tracks = await spotifyManager.fetchPlaylistTracks(playlist.id, 50);
                if (!tracks || tracks.length === 0) {
                    throw new Error("No Playable Tracks Resolved");
                }

                let added = 0;
                for (const t of tracks) {
                    try {
                        const searchRes = await player.search(`${t.name} ${t.artist}`, { requester: member.user });
                        if (searchRes && searchRes.tracks && searchRes.tracks.length > 0) {
                            player.queue.add(searchRes.tracks[0]);
                            added++;
                        }
                    } catch { }
                }

                if (!player.playing && !player.paused && added > 0) {
                    await player.play();
                }

                const fallbackContainer = new ContainerBuilder();
                fallbackContainer.addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`${client.emoji.check || "✅"} **Playlist Queued**`),
                );
                fallbackContainer.addSeparatorComponents(new SeparatorBuilder());

                const content =
                    `**Added Playlist To Queue**\n\n` +
                    `**${client.emoji.music || "🎵"} Playlist:** [${playlist.name}](${playlist.url})\n` +
                    `**${client.emoji.add || "➕"} Tracks Added:** \`${added}\`\n` +
                    `**${client.emoji.check || "✅"} Status:** Playing In <#${voiceChannel.id}>`;

                fallbackContainer.addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(content),
                );
                fallbackContainer.addSeparatorComponents(new SeparatorBuilder());

                return originalMessage.edit({
                    components: [fallbackContainer],
                    flags: MessageFlags.IsComponentsV2,
                });
            }
        } catch (playErr) {
            console.error("[Spotify Playlists] Error Enqueueing:", playErr.message);
            const errContainer = new ContainerBuilder();
            errContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`${client.emoji.cross || "❌"} **Playback Error**`),
            );
            errContainer.addSeparatorComponents(new SeparatorBuilder());
            errContainer.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`**Could Not Queue The Selected Playlist. Please Try Again.**`),
            );
            errContainer.addSeparatorComponents(new SeparatorBuilder());

            return originalMessage.edit({
                components: [errContainer],
                flags: MessageFlags.IsComponentsV2,
            });
        }
    },

    async reply(context, container, rows = []) {
        const payload = {
            components: rows.length > 0 ? [container, ...rows] : [container],
            flags: MessageFlags.IsComponentsV2,
        };

        if (context.deferred) {
            return await context.editReply({ ...payload, fetchReply: true });
        } else if (context.replied) {
            return await context.followUp({ ...payload, fetchReply: true });
        } else if (typeof context.reply === "function") {
            return await context.reply({ ...payload, fetchReply: true });
        } else if (context.channel && typeof context.channel.send === "function") {
            return await context.channel.send(payload);
        }
    },

    async editReply(context, sentMessage, container, rows = []) {
        const payload = {
            components: rows.length > 0 ? [container, ...rows] : [container],
            flags: MessageFlags.IsComponentsV2,
        };

        if (sentMessage && typeof sentMessage.edit === "function") {
            return await sentMessage.edit(payload).catch(() => { });
        } else if (context.editReply) {
            return await context.editReply(payload).catch(() => { });
        }
    },
};
