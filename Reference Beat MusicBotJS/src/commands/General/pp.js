const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "pp",
    category: "General",
    aliases: ["privacy", "privacypolicy", "data"],
    cooldown: 5,
    description: "View The Bot's Privacy Policy And Data Handling Practices.",
    slashOptions: [],

    async slashExecute(interaction, client) {
        const container = this._createPrivacyContainer(client);
        return interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    },

    async execute(message, args, client, prefix) {
        const container = this._createPrivacyContainer(client);
        return message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    },

    _createPrivacyContainer(client) {
        const header = new TextDisplayBuilder()
            .setContent(`# <:icon_2:1546081605855219732> Privacy Policy`);

        const separator1 = new SeparatorBuilder();

        const content = `## <:emoji_7:1546090122037039125> **Data We Collect**\n` +
            `> <:dot:1546791451164278784> **Discord User ID For Identification And Profile Services**\n` +
            `> <:dot:1546791451164278784> **Guild ID For Server-Specific Configurations And Prefixes**\n` +
            `> <:dot:1546791451164278784> **Custom Playlists And Saved Favorite Tracks**\n` +
            `> <:dot:1546791451164278784> **User Badges And Profile Information**\n\n` +
            `## <:emoji_7:1546090122037039125> **How We Use Data**\n` +
            `> <:dot:1546791451164278784> **Delivering Seamless High-Quality Music Playback**\n` +
            `> <:dot:1546791451164278784> **Storing User Playlists And Personal Preferences**\n` +
            `> <:dot:1546791451164278784> **Enforcing Anti-Abuse And Rate-Limit Protections**\n` +
            `> <:dot:1546791451164278784> **Continuously Improving Service Performance And Reliability**\n\n` +
            `## <:emoji_7:1546090122037039125> **Data Security & Privacy**\n` +
            `> <:dot:1546791451164278784> **All Data Is Stored Securely In Protected MongoDB Databases**\n` +
            `> <:dot:1546791451164278784> **We Never Sell Or Distribute Personal Data To Any Third Parties**\n` +
            `> <:dot:1546791451164278784> **Users May Request Complete Data Deletion In Our Support Server**`;

        const display = new TextDisplayBuilder().setContent(content);

        return new ContainerBuilder()
            .addTextDisplayComponents(header)
            .addSeparatorComponents(separator1)
            .addTextDisplayComponents(display);
    }
};
