const { ContainerBuilder, TextDisplayBuilder, MessageFlags } = require('discord.js');
const presets = require('../../utils/FilterPresets');

module.exports = {
    name: 'reggae',
    category: 'Filters',
    aliases: [],
    cooldown: 3,
    description: 'Applies Reggae Audio Equalizer Filter',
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

        await player.shoukaku?.setFilters({ equalizer: presets.reggae });
        player.currentFilter = 'Reggae';

        const successDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.check} Applied Reggae Audio Equalizer Filter Successfully!**`);

        const container = new ContainerBuilder()
            .addTextDisplayComponents(successDisplay);

        return message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    }
};
