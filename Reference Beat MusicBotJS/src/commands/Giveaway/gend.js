const {
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    ActionRowBuilder,
    ComponentType,
    MessageFlags,
    ContainerBuilder,
    TextDisplayBuilder,
    PermissionFlagsBits
} = require('discord.js');
const giveawayManager = require('../../utils/giveawayManager');

module.exports = {
    name: 'gend',
    aliases: ['giveawayend', 'gstop'],
    description: "End A Giveaway Manually.",
    category: 'Giveaway',

    async execute(message, args, client) {
        const authorId = message.author?.id || message.user?.id;
        const isOwner = client.isOwner ? client.isOwner(authorId) : client.owners?.includes(authorId);
        if (!message.member.permissions.has('ManageChannels') && !isOwner) {
            const display = new TextDisplayBuilder().setContent(`${client.emoji.warn} You Need \`Manage Channels\` Permissions.`);
            return message.reply({
                components: [new ContainerBuilder().addTextDisplayComponents(display)],
                flags: MessageFlags.IsComponentsV2 | (message.user ? MessageFlags.Ephemeral : 0)
            });
        }

        const selectedId = args[0];
        if (selectedId) {
            const gwy = client.db.giveaways.get(selectedId);
            if (!gwy || gwy.ended) {
                const display = new TextDisplayBuilder().setContent(`${client.emoji.cross} Active Giveaway Not Found With That ID.`);
                return message.reply({
                    components: [new ContainerBuilder().addTextDisplayComponents(display)],
                    flags: MessageFlags.IsComponentsV2
                });
            }
            await giveawayManager.endGiveaway(client, gwy);
            return;
        }

        const giveaways = client.db.giveaways.getActiveForChannel(message.channel.id);
        if (giveaways.length === 0) {
            const display = new TextDisplayBuilder().setContent(`${client.emoji.cross} No Active Giveaways Found In This Channel.`);
            return message.reply({
                components: [new ContainerBuilder().addTextDisplayComponents(display)],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (giveaways.length === 1) {
            await giveawayManager.endGiveaway(client, giveaways[0]);
            return;
        }

        const selectMenu = new StringSelectMenuBuilder()
            .setCustomId('gend_select')
            .setPlaceholder('Select A Giveaway To End')
            .addOptions(giveaways.map(g => new StringSelectMenuOptionBuilder().setLabel(g.prize.substring(0, 100)).setDescription(`Message ID: ${g.messageId}`).setValue(g.messageId)));

        const chooseDisplay = new TextDisplayBuilder().setContent(`${client.emoji.gwy} Multiple Active Giveaways Found. Please Select One:`);
        const msg = await message.reply({
            components: [new ContainerBuilder().addTextDisplayComponents(chooseDisplay), new ActionRowBuilder().addComponents(selectMenu)],
            flags: MessageFlags.IsComponentsV2
        });

        const collector = msg.createMessageComponentCollector({ componentType: ComponentType.StringSelect, time: 30000, filter: i => i.user.id === (message.author?.id || message.user?.id) });
        collector.on('collect', async i => {
            const gwy = giveaways.find(g => g.messageId === i.values[0]);
            await i.deferUpdate();
            await giveawayManager.endGiveaway(client, gwy);
            await i.deleteReply().catch(() => { });
            collector.stop();
        });
    }
};

