const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "teaminfo",
    category: "General",
    aliases: ["team", "devs", "developers", "credits"],
    cooldown: 5,
    description: "Shows Information About The Development Team And Credits.",

    async execute(message, args, client, prefix) {
        const container = this._createTeamInfoContainer(client);
        return message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    },

    async slashExecute(interaction, client) {
        const container = this._createTeamInfoContainer(client);
        return interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    },

    _createTeamInfoContainer(client) {
        const header = new TextDisplayBuilder()
            .setContent(`# <:icon_2:1546081605855219732> Development Team & Credits`);

        const creditsTitle = new TextDisplayBuilder()
            .setContent(`## <:emoji_12:1546149679027462227> **Core Credits**`);

        const creditsContent = new TextDisplayBuilder().setContent(
            `<:dot:1546791451164278784> **Owner:** \`Stvrlightttt0\` & \`Nikita.qt\`\n` +
            `<:dot:1546791451164278784> **Main Team:** \`79pvt\`, \`19pvt\`\n` +
            `<:dot:1546791451164278784> **Core Team:** \`Vidreaper\` & \`34pvt. \``
        );

        const featuresTitle = new TextDisplayBuilder()
            .setContent(`## <:emoji_12:1546149679027462227> **Features & Capabilities**`);

        const featuresContent = new TextDisplayBuilder().setContent(
            `<:dot:1546791451164278784> **High-Performance Lag-Free Audio Playback**\n` +
            `<:dot:1546791451164278784> **Custom Playlists, Spotify Linking, And 22 Audio Filters**\n` +
            `<:dot:1546791451164278784> **Advanced Modern ComponentsV2 User Interface**`
        );

        return new ContainerBuilder()
            .addTextDisplayComponents(header)
            .addSeparatorComponents(new SeparatorBuilder())
            .addTextDisplayComponents(creditsTitle)
            .addSeparatorComponents(new SeparatorBuilder())
            .addTextDisplayComponents(creditsContent)
            .addSeparatorComponents(new SeparatorBuilder())
            .addTextDisplayComponents(featuresTitle)
            .addSeparatorComponents(new SeparatorBuilder())
            .addTextDisplayComponents(featuresContent);
    }
};
