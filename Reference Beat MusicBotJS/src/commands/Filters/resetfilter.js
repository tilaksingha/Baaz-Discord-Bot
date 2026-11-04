const { ContainerBuilder, TextDisplayBuilder, MessageFlags } = require('discord.js');

module.exports = {
    name: 'resetfilter',
    category: 'Filters',
    aliases: ['clearfilter', 'nofilter', 'resetfilters', 'clearfilters'],
    cooldown: 3,
    description: 'Clears All Applied Audio Filters',
    args: false,
    usage: '',
    userPerms: [],
    player: true,
    inVoiceChannel: true,
    sameVoiceChannel: true,

    async execute(message, args, client, prefix) {
        const player = client.manager.players.get(message.guild.id);

        if (!player || !player.queue?.current) {
            const warnDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.warn} There Is No Song Currently Playing!**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(warnDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        await player.shoukaku?.clearFilters?.();
        player.currentFilter = 'None';

        const successDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.check} Cleared All Audio Filters Successfully!**`);

        const container = new ContainerBuilder()
            .addTextDisplayComponents(successDisplay);

        return message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    }
};
