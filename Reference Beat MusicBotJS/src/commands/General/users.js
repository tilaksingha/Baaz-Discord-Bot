const {
    MessageFlags,
    ContainerBuilder,
    TextDisplayBuilder
} = require('discord.js');
const emoji = require('../../emojis');

module.exports = {
    name: 'users',
    description: "Shows The Bot's Total Users And Servers",
    category: 'General',
    aliases: ['botusers'],

    async execute(message, args, client) {
        const totalServers = client.guilds.cache.size.toLocaleString();
        const totalUsers = client.users.cache.size.toLocaleString();

        const display = new TextDisplayBuilder()
            .setContent(
                `### ${client.emoji.users || emoji.info} Beat's **Total Users Are** \`${totalUsers}\` & **Total Servers Are** \`${totalServers}\`\n`
            );

        const container = new ContainerBuilder()
            .addTextDisplayComponents(display);

        return message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    }
};
