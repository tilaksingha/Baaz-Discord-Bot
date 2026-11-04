const {
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "playlistedit",
    category: "Playlists",
    aliases: ["pl-edit", "playlist-edit", "pledit", "editplaylist"],
    cooldown: 5,
    description: "Edits The Name Or Description Of A Custom Playlist",
    args: false,
    usage: "<Playlist Name> <Name|Desc> <New Value>",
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

        if (!args || args.length < 3) {
            const usageDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.warn} Usage: \`${prefix}playlistedit <Playlist Name> <name|desc> <New Value>\`**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(usageDisplay);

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

        const field = args[1].toLowerCase();
        const newValue = args.slice(2).join(" ").trim();

        if (field !== "name" && field !== "desc" && field !== "description") {
            const fieldError = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} Invalid Field. Please Choose Either \`name\` Or \`desc\`.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(fieldError);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        try {
            const updates = {};
            if (field === "name") {
                if (newValue.length > 50) {
                    throw new Error("Playlist Name Cannot Exceed 50 Characters");
                }
                updates.name = newValue;
            } else {
                if (newValue.length > 300) {
                    throw new Error("Playlist Description Cannot Exceed 300 Characters");
                }
                updates.description = newValue;
            }

            const updated = client.db.playlists.updatePlaylist(playlist.id, userId, updates);

            const successDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.check} Successfully Updated \`${field}\` For Playlist \`${updated.name}\`.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(successDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        } catch (err) {
            const errDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} Failed To Update Playlist:** \`${err.message}\``);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(errDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }
    }
};
