const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "tos",
    category: "General",
    aliases: ["terms", "termsofservice", "rules"],
    cooldown: 5,
    description: "View The Bot's Terms Of Service And Usage Guidelines.",

    async execute(message, args, client, prefix) {
        const container = this._createTermsContainer(client);
        return message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    },

    _createTermsContainer(client) {
        const header = new TextDisplayBuilder()
            .setContent(`# <:icon_2:1546081605855219732> Terms Of Service`);

        const separator1 = new SeparatorBuilder();

        const content = `## <:emoji_7:1546090122037039125> **Acceptable Use**\n` +
            `> <:dot:1546791451164278784> Use The Bot Responsibly And Comply With Discord Terms Of Service\n` +
            `> <:dot:1546791451164278784> Respect All Command Cooldowns And Rate Limits At All Times\n` +
            `> <:dot:1546791451164278784> Do Not Attempt To Exploit Or Abuse Music Playback Systems\n` +
            `> <:dot:1546791451164278784> Treat All Users And Server Communities With Mutual Respect\n\n` +
            `## <:emoji_7:1546090122037039125> **Service Availability**\n` +
            `> <:dot:1546791451164278784> Services Are Provided On An "As-Is" Basis Without Downtime Guarantees\n` +
            `> <:dot:1546791451164278784> Features And Commands May Receive Periodic Enhancements Or Changes\n` +
            `> <:dot:1546791451164278784> Bot Administration Reserves The Right To Restrict Abusive Behavior\n\n` +
            `## <:emoji_7:1546090122037039125> **Prohibited Activities**\n` +
            `> <:dot:1546791451164278784> Using Automated Scripts Or Bots To Spam Commands\n` +
            `> <:dot:1546791451164278784> Attempting To Bypass Cooldowns Or Security Safeguards\n` +
            `> <:dot:1546791451164278784> Engaging In Disruption, Harassment, Or Malicious Activity`;

        const display = new TextDisplayBuilder().setContent(content);

        return new ContainerBuilder()
            .addTextDisplayComponents(header)
            .addSeparatorComponents(separator1)
            .addTextDisplayComponents(display);
    }
};
