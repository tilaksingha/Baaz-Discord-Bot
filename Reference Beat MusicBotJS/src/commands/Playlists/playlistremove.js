const {
    ContainerBuilder,
    TextDisplayBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "playlistremove",
    category: "Playlists",
    aliases: ["pl-remove", "playlist-remove", "plremove", "deltrack"],
    cooldown: 5,
    description: "Removes A Specific Track From A Custom Playlist",
    args: false,
    usage: "<Playlist Name> [Track Number Or Name]",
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

        if (!args || args.length === 0) {
            const warnDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.warn} Missing Playlist Name. Usage: \`${prefix}playlistremove <Playlist Name> [Track Number]\`**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(warnDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const plName = args[0].toLowerCase();
        const playlist = userPlaylists.find(p => p.name.toLowerCase() === plName || p.id.toLowerCase() === plName);

        if (!playlist) {
            const notFoundDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} Playlist \`${args[0]}\` Was Not Found.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(notFoundDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const tracks = playlist.tracks || [];
        if (tracks.length === 0) {
            const emptyPlDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.info} Playlist \`${playlist.name}\` Has No Tracks To Remove.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(emptyPlDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (args.length > 1) {
            const trackArg = args.slice(1).join(" ").trim();
            const trackIndex = parseInt(trackArg, 10);
            let targetIdentifier = null;
            let removedTitle = null;

            if (!isNaN(trackIndex) && trackIndex >= 1 && trackIndex <= tracks.length) {
                targetIdentifier = tracks[trackIndex - 1].identifier;
                removedTitle = tracks[trackIndex - 1].title;
            } else {
                const found = tracks.find(t => t.title.toLowerCase().includes(trackArg.toLowerCase()));
                if (found) {
                    targetIdentifier = found.identifier;
                    removedTitle = found.title;
                }
            }

            if (!targetIdentifier) {
                const notFoundDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} Could Not Find Track \`${trackArg}\` In Playlist \`${playlist.name}\`.**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(notFoundDisplay);

                return message.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            try {
                const updatedPl = client.db.playlists.removeTrackFromPlaylist(playlist.id, userId, targetIdentifier);

                const successDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.check} Removed \`${removedTitle.substring(0, 45)}\` From \`${updatedPl.name}\` [${updatedPl.trackCount} Tracks Left].**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(successDisplay);

                return message.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            } catch (err) {
                const errDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} Failed To Remove Track: ${err.message}**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(errDisplay);

                return message.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }
        }

        const selectOptions = tracks.slice(0, 25).map((t, idx) => ({
            label: `${idx + 1}. ${t.title.substring(0, 50)}`,
            description: `Artist: ${t.author ? t.author.substring(0, 30) : "Unknown"}`,
            value: t.identifier,
            emoji: client.emoji.remove || client.emoji.cross || "❌"
        }));

        const menuRow = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId("remove_track_select")
                .setPlaceholder("Select Track To Remove")
                .addOptions(selectOptions)
        );

        const promptDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.remove || client.emoji.warn} Select The Track You Want To Remove From \`${playlist.name}\`:**`);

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
            const trackId = i.values[0];
            const targetTrack = tracks.find(t => t.identifier === trackId);

            try {
                const updatedPl = client.db.playlists.removeTrackFromPlaylist(playlist.id, userId, trackId);

                const successDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.check} Removed \`${targetTrack?.title?.substring(0, 45) || "Track"}\` From \`${updatedPl.name}\` [${updatedPl.trackCount} Tracks Left].**`);

                const successContainer = new ContainerBuilder()
                    .addTextDisplayComponents(successDisplay);

                await i.update({
                    components: [successContainer],
                    flags: MessageFlags.IsComponentsV2
                });
            } catch (err) {
                const errDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} Failed To Remove Track:** \`${err.message}\``);

                const errContainer = new ContainerBuilder()
                    .addTextDisplayComponents(errDisplay);

                await i.update({
                    components: [errContainer],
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
