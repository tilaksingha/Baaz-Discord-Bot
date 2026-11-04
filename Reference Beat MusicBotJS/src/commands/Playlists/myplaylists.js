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
    name: "myplaylists",
    category: "Playlists",
    aliases: ["playlists", "my-playlists", "myplaylist", "mypl"],
    cooldown: 5,
    description: "Displays All Your Custom Music Playlists",
    args: false,
    usage: "",
    userPerms: [],
    player: false,
    inVoiceChannel: false,
    sameVoiceChannel: false,

    async execute(message, args, client, prefix) {
        const userId = message.author.id;
        const userPlaylists = client.db.playlists.getUserPlaylists(userId);

        if (!userPlaylists || userPlaylists.length === 0) {
            const emptyDisplay = new TextDisplayBuilder()
                .setContent(
                    `**${client.emoji.info} No Custom Playlists Found. Create One Using \`${prefix}createplaylist <Name> [Description]\`.**`
                );

            const container = new ContainerBuilder()
                .addTextDisplayComponents(emptyDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const stats = client.db.playlists.getPlaylistStats(userId);
        const playlistsPerPage = 5;
        const totalPages = Math.ceil(userPlaylists.length / playlistsPerPage);
        let currentPage = 0;

        const buildPage = (page) => {
            const start = page * playlistsPerPage;
            const currentList = userPlaylists.slice(start, start + playlistsPerPage);

            const headerDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji.dance} Your Custom Playlists (${stats.totalPlaylists})`);

            const statsDisplay = new TextDisplayBuilder()
                .setContent(
                    `- ${client.emoji.wickarrow} **Total Playlists:** \`${stats.totalPlaylists}\`\n` +
                    `- ${client.emoji.wickarrow} **Total Tracks:** \`${stats.totalTracks}\`\n` +
                    `- ${client.emoji.wickarrow} **Total Duration:** \`${formatDuration(stats.totalDuration)}\``
                );

            const entries = currentList.map((pl, idx) => {
                const num = start + idx + 1;
                const trackCount = pl.trackCount || 0;
                const duration = formatDuration(pl.totalDuration || 0);
                const desc = pl.description ? `\n> - **${pl.description}**` : "";
                return `**\`${num}.\` ${pl.name}** \`[${trackCount} Tracks | ${duration}]\`${desc}\n-# **ID:**\`${pl.id}\``;
            });

            const listDisplay = new TextDisplayBuilder()
                .setContent(entries.join("\n\n"));

            const footerDisplay = new TextDisplayBuilder()
                .setContent(`-# **Page ${page + 1} Of ${totalPages} • Use**\`${prefix}loadplaylist <Name>\` To Play`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(headerDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(statsDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(listDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(footerDisplay);

            const rows = [];

            if (totalPages > 1) {
                const navRow = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId("pl_prev")
                        .setEmoji(client.emoji?.previous || "<:emoji_29:1546149289426690170>")
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(page === 0),
                    new ButtonBuilder()
                        .setCustomId("pl_next")
                        .setEmoji(client.emoji?.skip || "<:emoji_15:1546149609867317259>")
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(page === totalPages - 1)
                );
                rows.push(navRow);
            }

            const selectOptions = currentList.map((pl) => ({
                label: pl.name.substring(0, 50),
                description: `${pl.trackCount || 0} Tracks • Duration: ${formatDuration(pl.totalDuration || 0)}`,
                value: pl.id,
                emoji: client.emoji.like || "🎵"
            }));

            const selectRow = new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId("pl_info_select")
                    .setPlaceholder("Select A Playlist To View Details")
                    .addOptions(selectOptions)
            );
            rows.push(selectRow);

            return { container, rows };
        };

        const initial = buildPage(currentPage);
        const msg = await message.reply({
            components: [initial.container, ...initial.rows],
            flags: MessageFlags.IsComponentsV2
        });

        const collector = msg.createMessageComponentCollector({
            filter: (i) => i.user.id === message.author.id,
            time: 120000
        });

        collector.on("collect", async (i) => {
            if (i.isButton()) {
                if (i.customId === "pl_prev" && currentPage > 0) {
                    currentPage--;
                } else if (i.customId === "pl_next" && currentPage < totalPages - 1) {
                    currentPage++;
                }

                const updated = buildPage(currentPage);
                await i.update({
                    components: [updated.container, ...updated.rows],
                    flags: MessageFlags.IsComponentsV2
                });
            } else if (i.isStringSelectMenu()) {
                const selectedId = i.values[0];
                const selectedPl = client.db.playlists.getPlaylist(selectedId);

                if (!selectedPl) {
                    return i.reply({
                        content: `**${client.emoji.cross} Playlist Not Found.**`,
                        flags: MessageFlags.Ephemeral
                    });
                }

                const infoTracks = (selectedPl.tracks || []).slice(0, 10).map((t, idx) => {
                    return `**\`${idx + 1}.\`** [${t.title.substring(0, 45)}](${t.uri || "https://discord.com"}) - \`${t.author || "Unknown"}\``;
                }).join("\n") || "No Tracks Added Yet.";

                const detailDisplay = new TextDisplayBuilder()
                    .setContent(
                        `### ${client.emoji.dance} Playlist: ${selectedPl.name}\n` +
                        `- ${client.emoji.wickarrow} **Total Tracks:** \`${selectedPl.trackCount || 0}\`\n` +
                        `- ${client.emoji.wickarrow} **Total Duration:** \`${formatDuration(selectedPl.totalDuration || 0)}\`\n` +
                        `- ${client.emoji.wickarrow} **Description:** ${selectedPl.description ? `\`${selectedPl.description}\`` : "None"}\n\n` +
                        `**First Tracks:**\n${infoTracks}\n\n` +
                        `-# **Use**\`${prefix}loadplaylist ${selectedPl.name}\` To Play In Voice Channel.`
                    );

                const detailContainer = new ContainerBuilder()
                    .addTextDisplayComponents(detailDisplay);

                await i.reply({
                    components: [detailContainer],
                    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                });
            }
        });

        collector.on("end", async () => {
            await msg.delete().catch(() => {});
        });
    }
};
