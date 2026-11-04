const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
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
    name: "playlistinfo",
    category: "Playlists",
    aliases: ["pl-info", "playlist-info", "plinfo", "pldetails"],
    cooldown: 5,
    description: "Displays Detailed Information And Track List Of A Playlist",
    args: false,
    usage: "<Playlist Name>",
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

        const renderPlaylistView = async (playlist, initialInteraction = null) => {
            const tracks = playlist.tracks || [];
            const tracksPerPage = 10;
            const totalPages = Math.max(1, Math.ceil(tracks.length / tracksPerPage));
            let currentPage = 0;

            const buildPage = (page) => {
                const start = page * tracksPerPage;
                const pageTracks = tracks.slice(start, start + tracksPerPage);

                const headerDisplay = new TextDisplayBuilder()
                    .setContent(`### ${client.emoji.dance} Playlist: ${playlist.name}`);

                const detailsDisplay = new TextDisplayBuilder()
                    .setContent(
                        `- ${client.emoji.wickarrow} **Playlist ID:** \`${playlist.id}\`\n` +
                        `- ${client.emoji.wickarrow} **Total Tracks:** \`${playlist.trackCount || 0}\`\n` +
                        `- ${client.emoji.wickarrow} **Total Duration:** \`${formatDuration(playlist.totalDuration || 0)}\`\n` +
                        `- ${client.emoji.wickarrow} **Description:** ${playlist.description ? `\`${playlist.description}\`` : "None"}\n` +
                        `- ${client.emoji.wickarrow} **Created At:** \`${new Date(playlist.createdAt).toLocaleDateString()}\``
                    );

                const trackEntries = pageTracks.map((t, idx) => {
                    const num = start + idx + 1;
                    const dur = formatDuration(t.duration);
                    return `**\`${num}.\`** [${t.title.substring(0, 40)}](${t.uri}) - \`${t.author}\` \`[${dur}]\``;
                });

                const trackListContent = trackEntries.length > 0
                    ? trackEntries.join("\n")
                    : "No Tracks In This Playlist Yet.";

                const listDisplay = new TextDisplayBuilder()
                    .setContent(`**Track List:**\n${trackListContent}`);

                const footerDisplay = new TextDisplayBuilder()
                    .setContent(`-# **Page ${page + 1} Of ${totalPages} • Use**\`${prefix}loadplaylist ${playlist.name}\` To Play`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(headerDisplay)
                    .addSeparatorComponents(new SeparatorBuilder())
                    .addTextDisplayComponents(detailsDisplay)
                    .addSeparatorComponents(new SeparatorBuilder())
                    .addTextDisplayComponents(listDisplay)
                    .addSeparatorComponents(new SeparatorBuilder())
                    .addTextDisplayComponents(footerDisplay);

                const rows = [];
                if (totalPages > 1) {
                    const navRow = new ActionRowBuilder().addComponents(
                        new ButtonBuilder()
                            .setCustomId("pl_info_prev")
                            .setEmoji(client.emoji?.previous || "<:emoji_29:1546149289426690170>")
                            .setStyle(ButtonStyle.Secondary)
                            .setDisabled(page === 0),
                        new ButtonBuilder()
                            .setCustomId("pl_info_next")
                            .setEmoji(client.emoji?.skip || "<:emoji_15:1546149609867317259>")
                            .setStyle(ButtonStyle.Secondary)
                            .setDisabled(page === totalPages - 1)
                    );
                    rows.push(navRow);
                }

                return { container, rows };
            };

            const initial = buildPage(currentPage);
            let activeMsg;

            if (initialInteraction) {
                activeMsg = await initialInteraction.update({
                    components: [initial.container, ...initial.rows],
                    flags: MessageFlags.IsComponentsV2,
                    fetchReply: true
                });
            } else {
                activeMsg = await message.reply({
                    components: [initial.container, ...initial.rows],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            if (totalPages > 1) {
                const collector = activeMsg.createMessageComponentCollector({
                    filter: (i) => i.user.id === message.author.id,
                    time: 90000
                });

                collector.on("collect", async (i) => {
                    if (i.customId === "pl_info_prev" && currentPage > 0) {
                        currentPage--;
                    } else if (i.customId === "pl_info_next" && currentPage < totalPages - 1) {
                        currentPage++;
                    }

                    const updated = buildPage(currentPage);
                    await i.update({
                        components: [updated.container, ...updated.rows],
                        flags: MessageFlags.IsComponentsV2
                    });
                });

                collector.on("end", async () => {
                    await activeMsg.delete().catch(() => {});
                });
            }
        };

        if (targetPlaylist) {
            return renderPlaylistView(targetPlaylist);
        }

        const selectOptions = userPlaylists.slice(0, 25).map((pl) => ({
            label: pl.name.substring(0, 50),
            description: `${pl.trackCount || 0} Tracks • Duration: ${formatDuration(pl.totalDuration || 0)}`,
            value: pl.id,
            emoji: client.emoji.like || "🎵"
        }));

        const menuRow = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId("playlist_info_select")
                .setPlaceholder("Select A Playlist To Inspect")
                .addOptions(selectOptions)
        );

        const promptDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.info} Select A Playlist To View Detailed Information:**`);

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
            await renderPlaylistView(pl, i);
        });

        collector.on("end", async (_, reason) => {
            if (reason === "time") {
                await msg.delete().catch(() => {});
            }
        });
    }
};
