const {
    ContainerBuilder,
    TextDisplayBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "deleteplaylist",
    category: "Playlists",
    aliases: ["delplaylist", "del-playlist", "del-playlists", "delete-pl"],
    cooldown: 5,
    description: "Deletes A Custom Music Playlist",
    args: false,
    usage: "<Playlist Name Or ID>",
    userPerms: [],
    player: false,
    inVoiceChannel: false,
    sameVoiceChannel: false,

    async execute(message, args, client, prefix) {
        const userId = message.author.id;
        const userPlaylists = client.db.playlists.getUserPlaylists(userId);

        if (!userPlaylists || userPlaylists.length === 0) {
            const warnDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.warn} No Playlists Found. Create One Using \`${prefix}createplaylist <Name>\`.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(warnDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (args && args.length > 0) {
            const query = args.join(" ").toLowerCase();
            const target = userPlaylists.find(pl => pl.id.toLowerCase() === query || pl.name.toLowerCase() === query);

            if (!target) {
                const errorDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} Could Not Find Any Playlist Matching \`${args.join(" ")}\`.**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(errorDisplay);

            return message.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            try {
                client.db.playlists.deletePlaylist(target.id, userId);

                const successDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.check} Successfully Deleted Playlist \`${target.name}\`.**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(successDisplay);

                return message.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            } catch (error) {
                const errorDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} Failed To Delete Playlist: ${error.message}**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(errorDisplay);

                return message.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }
        }

        const selectOptions = userPlaylists.slice(0, 25).map((pl) => ({
            label: pl.name.substring(0, 50),
            description: `${pl.trackCount || 0} Tracks • Created ${new Date(pl.createdAt).toLocaleDateString()}`,
            value: pl.id,
            emoji: client.emoji.remove || client.emoji.cross
        }));

        const menuRow = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId("delete_playlist_select")
                .setPlaceholder("Select A Playlist To Delete")
                .addOptions(selectOptions)
        );

        const promptDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.remove || client.emoji.warn} Select The Playlist You Wish To Delete Below:**`);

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
            const target = userPlaylists.find(pl => pl.id === playlistId);

            if (!target) {
                const notFoundDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} The Selected Playlist Could Not Be Found.**`);
                return i.reply({
                    components: [new ContainerBuilder().addTextDisplayComponents(notFoundDisplay)],
                    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                });
            }

            try {
                client.db.playlists.deletePlaylist(playlistId, userId);

                const deletedDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.check} Successfully Deleted Playlist \`${target.name}\`.**`);

                const updatedContainer = new ContainerBuilder()
                    .addTextDisplayComponents(deletedDisplay);

                await i.update({
                    components: [updatedContainer],
                    flags: MessageFlags.IsComponentsV2
                });
            } catch (err) {
                const errorDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} Failed To Delete Playlist: ${err.message}**`);

                const errorContainer = new ContainerBuilder()
                    .addTextDisplayComponents(errorDisplay);

                await i.update({
                    components: [errorContainer],
                    flags: MessageFlags.IsComponentsV2
                });
            }
        });

        collector.on("end", async (_, reason) => {
            if (reason === "time") {
                await msg.delete().catch(() => {});
            }
        });
    }
};
