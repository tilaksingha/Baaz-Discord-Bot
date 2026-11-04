const {
    ContainerBuilder,
    TextDisplayBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    MessageFlags
} = require("discord.js");

function formatDuration(ms) {
    if (!ms || isNaN(ms)) return "00:00";
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours > 0) {
        return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
    }
    return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

module.exports = {
    name: "add2playlist",
    category: "Playlists",
    aliases: ["addtoplaylist", "add-to-playlist", "add2pl", "pladd"],
    cooldown: 5,
    description: "Adds Current Song Or Searched Track To A Custom Playlist",
    args: false,
    usage: "<Playlist Name> [Query Or URL]",
    userPerms: [],
    player: false,
    inVoiceChannel: false,
    sameVoiceChannel: false,

    async execute(message, args, client, prefix) {
        const userId = message.author.id;
        const userPlaylists = client.db.playlists.getUserPlaylists(userId);

        if (!userPlaylists || userPlaylists.length === 0) {
            const emptyDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.warn} No Playlists Found. Create One Using \`${prefix}createplaylist <Name>\`.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(emptyDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        let targetPlaylist = null;
        let query = null;

        if (args && args.length > 0) {
            const firstArg = args[0].toLowerCase();
            targetPlaylist = userPlaylists.find(pl => pl.name.toLowerCase() === firstArg || pl.id.toLowerCase() === firstArg);

            if (targetPlaylist) {
                query = args.slice(1).join(" ").trim() || null;
            } else {
                query = args.join(" ").trim();
            }
        }

        const resolveTrackAndAdd = async (playlist, searchInput, interaction = null) => {
            let trackInfo = null;

            if (searchInput) {
                try {
                    const result = await client.manager.search(searchInput, { requester: message.author });
                    if (result && result.tracks && result.tracks.length > 0) {
                        const t = result.tracks[0];
                        trackInfo = {
                            identifier: t.identifier || t.uri,
                            title: t.title || "Unknown Title",
                            author: t.author || "Unknown Artist",
                            uri: t.uri,
                            duration: t.length || 0,
                            sourceName: t.sourceName || "youtube",
                            artworkUrl: t.thumbnail || null
                        };
                    }
                } catch (err) {
                    console.error("[Search Error]", err);
                }
            } else {
                const player = client.manager.players.get(message.guild.id);
                if (player && player.queue && player.queue.current) {
                    const t = player.queue.current;
                    trackInfo = {
                        identifier: t.identifier || t.uri,
                        title: t.title || "Unknown Title",
                        author: t.author || "Unknown Artist",
                        uri: t.uri,
                        duration: t.length || 0,
                        sourceName: t.sourceName || "youtube",
                        artworkUrl: t.thumbnail || null
                    };
                }
            }

            if (!trackInfo) {
                const noTrackDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} No Song Found. Please Provide A Search Query Or Play A Song In Voice Channel.**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(noTrackDisplay);

                if (interaction) {
                    return interaction.reply({
                        components: [container],
                        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                    });
                } else {
                    return message.reply({
                        components: [container],
                        flags: MessageFlags.IsComponentsV2
                    });
                }
            }

            try {
                const updatedPl = client.db.playlists.addTrackToPlaylist(playlist.id, userId, trackInfo);

                const successDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.check} Added [${trackInfo.title.substring(0, 50)}](${trackInfo.uri}) To \`${updatedPl.name}\` [${updatedPl.trackCount} Tracks].**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(successDisplay);

                if (interaction) {
                    return interaction.update({
                        components: [container],
                        flags: MessageFlags.IsComponentsV2
                    });
                } else {
                    return message.reply({
                        components: [container],
                        flags: MessageFlags.IsComponentsV2
                    });
                }
            } catch (error) {
                const errDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} Failed To Add Track: ${error.message}**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(errDisplay);

                if (interaction) {
                    return interaction.reply({
                        components: [container],
                        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                    });
                } else {
                    return message.reply({
                        components: [container],
                        flags: MessageFlags.IsComponentsV2
                    });
                }
            }
        };

        if (targetPlaylist) {
            return resolveTrackAndAdd(targetPlaylist, query);
        }

        const selectOptions = userPlaylists.slice(0, 25).map((pl) => ({
            label: pl.name.substring(0, 50),
            description: `${pl.trackCount || 0} Tracks • Duration: ${formatDuration(pl.totalDuration || 0)}`,
            value: pl.id,
            emoji: client.emoji.add || "➕"
        }));

        const menuRow = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId("add_track_playlist_select")
                .setPlaceholder("Select Target Playlist")
                .addOptions(selectOptions)
        );

        const promptDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.info} Select Which Custom Playlist You Wish To Add The Track To:**`);

        const container = new ContainerBuilder()
            .addTextDisplayComponents(promptDisplay);

        const msg = await message.reply({
            components: [container, menuRow],
            flags: MessageFlags.IsComponentsV2
        });

        const collector = msg.createMessageComponentCollector({
            filter: (i) => i.user.id === message.author.id,
            time: 60000,
            max: 1
        });

        collector.on("collect", async (i) => {
            const playlistId = i.values[0];
            const pl = client.db.playlists.getPlaylist(playlistId);
            if (!pl) {
                const notFoundDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} The Selected Playlist Could Not Be Found.**`);
                return i.reply({
                    components: [new ContainerBuilder().addTextDisplayComponents(notFoundDisplay)],
                    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                });
            }
            await resolveTrackAndAdd(pl, query, i);
        });

        collector.on("end", async (_, reason) => {
            if (reason === "time") {
                await msg.delete().catch(() => { });
            }
        });
    }
};
