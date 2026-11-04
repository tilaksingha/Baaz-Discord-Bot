const {
    ContainerBuilder,
    TextDisplayBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    MessageFlags
} = require("discord.js");

const { hasAvailableNodes } = require("../../utils/nodeUtils");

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
    name: "loadplaylist",
    category: "Playlists",
    aliases: ["loadpl", "load-playlist", "load-pl", "playplaylist", "playpl"],
    cooldown: 5,
    description: "Plays All Tracks From A Custom Playlist In Your Voice Channel",
    args: false,
    usage: "<Playlist Name>",
    userPerms: [],
    player: false,
    inVoiceChannel: true,
    sameVoiceChannel: true,

    async execute(message, args, client, prefix) {
        const userId = message.author.id;
        const voiceChannel = message.member.voice.channel;

        if (!voiceChannel) {
            const errorDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} You Must Be In A Voice Channel To Load A Playlist!**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(errorDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const userPlaylists = client.db.playlists.getUserPlaylists(userId);

        if (!userPlaylists || userPlaylists.length === 0) {
            const emptyDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.warn} No Playlists Found. Create One Using \`${prefix}CreatePlaylist <Name>\`.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(emptyDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        let targetPlaylist = null;
        if (args && args.length > 0) {
            const query = args.join(" ").toLowerCase();
            targetPlaylist = userPlaylists.find(p => p.name.toLowerCase() === query || p.id.toLowerCase() === query);

            if (!targetPlaylist) {
                const notFoundDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} Playlist Matching \`${args.join(" ")}\` Was Not Found.**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(notFoundDisplay);

                return message.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }
        }

        const loadAndQueue = async (playlist, interaction = null) => {
            const tracks = playlist.tracks || [];
            if (tracks.length === 0) {
                const emptyPlDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.info} Playlist \`${playlist.name}\` Is Empty. Use \`${prefix}Add2Playlist ${playlist.name}\` To Add Tracks.**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(emptyPlDisplay);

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

            if (!hasAvailableNodes(client.manager)) {
                const nodeErrorDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} The Music Server Is Currently Unavailable. Please Try Again Later.**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(nodeErrorDisplay);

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

            let player = client.manager.players.get(message.guild.id);

            if (!player) {
                try {
                    player = await client.manager.createPlayer({
                        guildId: message.guild.id,
                        voiceId: voiceChannel.id,
                        textId: message.channel.id,
                        volume: 80,
                        deaf: true
                    });
                } catch (createErr) {
                    console.error("[Player Create Error]", createErr);
                    const errDisplay = new TextDisplayBuilder()
                        .setContent(`**${client.emoji.cross} Failed To Connect To Voice Channel:** \`${createErr.message}\``);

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
            } else {
                if (player.voiceId !== voiceChannel.id) {
                    const diffChannelDisplay = new TextDisplayBuilder()
                        .setContent(`**${client.emoji.cross} You Must Be In The Same Voice Channel As The Bot!**`);

                    const container = new ContainerBuilder()
                        .addTextDisplayComponents(diffChannelDisplay);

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

                if (player.textId !== message.channel.id) {
                    player.textId = message.channel.id;
                }
            }

            const loadingDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.load} Loading \`${tracks.length}\` Tracks From \`${playlist.name}\`...**`);

            const loadingContainer = new ContainerBuilder()
                .addTextDisplayComponents(loadingDisplay);

            let statusMsg;
            if (interaction) {
                statusMsg = await interaction.update({
                    components: [loadingContainer],
                    flags: MessageFlags.IsComponentsV2,
                    fetchReply: true
                });
            } else {
                statusMsg = await message.reply({
                    components: [loadingContainer],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            let loadedCount = 0;
            const batchSize = 5;

            for (let i = 0; i < tracks.length; i += batchSize) {
                const batch = tracks.slice(i, i + batchSize);
                const batchPromises = batch.map(async (t) => {
                    try {
                        const searchResult = await player.search(t.uri || `${t.title} ${t.author}`, { requester: message.author });
                        if (searchResult && searchResult.tracks && searchResult.tracks.length > 0) {
                            player.queue.add(searchResult.tracks[0]);
                            return true;
                        }
                    } catch (e) {
                        console.error("[Track Search Error]", e);
                    }
                    return false;
                });

                const results = await Promise.all(batchPromises);
                loadedCount += results.filter(Boolean).length;
            }

            if (!player.playing && !player.paused) {
                await player.play();
            }

            const successDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.dance || client.emoji.check} Queued \`${loadedCount}\` Tracks From \`${playlist.name}\` In <#${voiceChannel.id}>.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(successDisplay);

            return statusMsg.edit({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        };

        if (targetPlaylist) {
            return loadAndQueue(targetPlaylist);
        }

        const selectOptions = userPlaylists.slice(0, 25).map((pl) => ({
            label: pl.name.substring(0, 50),
            description: `${pl.trackCount || 0} Tracks • Duration: ${formatDuration(pl.totalDuration || 0)}`,
            value: pl.id,
            emoji: client.emoji.play || "▶️"
        }));

        const menuRow = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId("load_playlist_select")
                .setPlaceholder("Select A Playlist To Play")
                .addOptions(selectOptions)
        );

        const promptDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.info} Select Which Custom Playlist You Wish To Play:**`);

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
                return i.reply({
                    content: `**${client.emoji.cross} Playlist Not Found.**`,
                    flags: MessageFlags.Ephemeral
                });
            }
            await loadAndQueue(pl, i);
        });

        collector.on("end", async (_, reason) => {
            if (reason === "time") {
                await msg.delete().catch(() => { });
            }
        });
    }
};
