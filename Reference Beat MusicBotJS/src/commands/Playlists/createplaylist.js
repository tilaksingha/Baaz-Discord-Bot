const {
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "createplaylist",
    category: "Playlists",
    aliases: ["create-playlist", "createpl", "create-pl", "plcreate"],
    cooldown: 5,
    description: "Creates A New Custom Music Playlist",
    args: false,
    usage: "<Name> [Description]",
    userPerms: [],
    player: false,
    inVoiceChannel: false,
    sameVoiceChannel: false,

    async execute(message, args, client, prefix) {
        const userId = message.author.id;

        if (!args || args.length === 0) {
            const warnDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.warn} Please Provide A Valid Playlist Name. Usage: \`${prefix}createplaylist <Name> [Description]\`**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(warnDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const name = args[0];
        const description = args.slice(1).join(" ") || null;

        if (name.length > 50) {
            const errorDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} Playlist Name Cannot Exceed 50 Characters.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(errorDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (description && description.length > 300) {
            const errorDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} Playlist Description Cannot Exceed 300 Characters.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(errorDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        try {
            const playlist = client.db.playlists.createPlaylist(userId, name, description);

            const successDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.check} Successfully Created Playlist \`${playlist.name}\` (\`${playlist.id}\`).**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(successDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        } catch (error) {
            const errorDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} Failed To Create Playlist: ${error.message}**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(errorDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }
    }
};
