const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags,
    ComponentType
} = require('discord.js');

module.exports = {
    name: 'branding',
    aliases: ['setprofile', 'botprofile', 'customize'],
    description: "Customize The Bot's Server Profile (Avatar, Banner, Bio, Nickname).",
    category: 'Owner',

    async execute(message, args, client) {
        const customizeButton = new ButtonBuilder()
            .setCustomId('open_branding_form')
            .setLabel('Customize Bot Profile')
            .setStyle(ButtonStyle.Secondary);

        const resetButton = new ButtonBuilder()
            .setCustomId('reset_branding')
            .setLabel('Reset To Default')
            .setStyle(ButtonStyle.Secondary);

        const row = new ActionRowBuilder().addComponents(customizeButton, resetButton);

        const display = new TextDisplayBuilder()
            .setContent(`# **${client.emoji?.config || '<:emoji_41:1546096690006724650>'} Customize Or Reset The Bot's Server Profile.**`);

        const container = new ContainerBuilder()
            .addTextDisplayComponents(display)
            .addSeparatorComponents(new SeparatorBuilder())
            .addActionRowComponents(row);

        const msg = await message.reply({
            content: '',
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });

        const collector = msg.createMessageComponentCollector({
            componentType: ComponentType.Button,
            time: 300000
        });

        collector.on('collect', async (interaction) => {
            if (interaction.user.id !== message.author.id) {
                const errorDisplay = new TextDisplayBuilder()
                    .setContent(`${client.emoji?.cross} Only ${message.author.username} Can Use This!`);

                const errorContainer = new ContainerBuilder()
                    .addTextDisplayComponents(errorDisplay);

                return interaction.reply({
                    content: '',
                    components: [errorContainer],
                    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                });
            }

            if (interaction.customId === 'open_branding_form') {
                const modal = new ModalBuilder()
                    .setCustomId('branding_modal')
                    .setTitle('Bot Profile Customization');

                const avatarInput = new TextInputBuilder()
                    .setCustomId('avatar_url')
                    .setLabel('Avatar URL')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false)
                    .setPlaceholder('');

                const bannerInput = new TextInputBuilder()
                    .setCustomId('banner_url')
                    .setLabel('Banner URL')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false)
                    .setPlaceholder('');

                const bioInput = new TextInputBuilder()
                    .setCustomId('bio_text')
                    .setLabel('Bio')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false)
                    .setMaxLength(190)
                    .setPlaceholder('');

                const nicknameInput = new TextInputBuilder()
                    .setCustomId('nickname_text')
                    .setLabel('Nickname')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false)
                    .setMaxLength(32)
                    .setPlaceholder('');

                const row1 = new ActionRowBuilder().addComponents(avatarInput);
                const row2 = new ActionRowBuilder().addComponents(bannerInput);
                const row3 = new ActionRowBuilder().addComponents(bioInput);
                const row4 = new ActionRowBuilder().addComponents(nicknameInput);

                modal.addComponents(row1, row2, row3, row4);

                await interaction.showModal(modal);

                try {
                    const modalSubmit = await interaction.awaitModalSubmit({
                        time: 300000,
                        filter: (i) => i.customId === 'branding_modal' && i.user.id === message.author.id
                    });

                    const avatarUrl = modalSubmit.fields.getTextInputValue('avatar_url') || null;
                    const bannerUrl = modalSubmit.fields.getTextInputValue('banner_url') || null;
                    const bio = modalSubmit.fields.getTextInputValue('bio_text') || null;
                    const nickname = modalSubmit.fields.getTextInputValue('nickname_text') || null;

                    if (!avatarUrl && !bannerUrl && !bio && !nickname) {
                        const errorDisplay = new TextDisplayBuilder()
                            .setContent(`${client.emoji?.cross} Please Fill At Least One Field!`);

                        const errorContainer = new ContainerBuilder()
                            .addTextDisplayComponents(errorDisplay);

                        return modalSubmit.reply({
                            content: '',
                            components: [errorContainer],
                            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                        });
                    }

                    const changes = [
                        nickname ? `Nickname: \`${nickname}\`` : '',
                        bio ? `Bio: \`${bio}\`` : '',
                        avatarUrl ? `[Avatar](${avatarUrl})` : '',
                        bannerUrl ? `[Banner](${bannerUrl})` : ''
                    ].filter(Boolean).join(' • ');

                    const previewDisplay = new TextDisplayBuilder()
                        .setContent(`**${client.emoji?.info || '<:emoji_7:1546090122037039125>'} Confirm Changes:** ${changes}`);

                    const confirmButton = new ButtonBuilder()
                        .setCustomId('confirm_branding')
                        .setLabel('Confirm')
                        .setStyle(ButtonStyle.Secondary);

                    const cancelButton = new ButtonBuilder()
                        .setCustomId('cancel_branding')
                        .setLabel('Cancel')
                        .setStyle(ButtonStyle.Secondary);

                    const actionRow = new ActionRowBuilder().addComponents(confirmButton, cancelButton);

                    const previewContainer = new ContainerBuilder()
                        .addTextDisplayComponents(previewDisplay)
                        .addSeparatorComponents(new SeparatorBuilder())
                        .addActionRowComponents(actionRow);

                    await modalSubmit.deferUpdate();

                    await msg.edit({
                        content: '',
                        components: [previewContainer],
                        flags: MessageFlags.IsComponentsV2
                    });

                    const modalData = { avatarUrl, bannerUrl, bio, nickname };

                    const confirmCollector = msg.createMessageComponentCollector({
                        componentType: ComponentType.Button,
                        time: 60000,
                        filter: (i) => i.user.id === message.author.id && (i.customId === 'confirm_branding' || i.customId === 'cancel_branding')
                    });

                    confirmCollector.on('collect', async (btnInteraction) => {
                        if (btnInteraction.customId === 'confirm_branding') {
                            try {
                                const guild = message.guild;
                                const botMember = guild.members.me;

                                if (modalData.nickname) {
                                    await botMember.setNickname(modalData.nickname);
                                }

                                if (modalData.avatarUrl || modalData.bannerUrl || modalData.bio) {
                                    try {
                                        const { Routes } = require('discord.js');
                                        const axios = require('axios');
                                        const patchData = {};

                                        if (modalData.avatarUrl) {
                                            const response = await axios.get(modalData.avatarUrl, { responseType: 'arraybuffer' });
                                            const base64 = Buffer.from(response.data, 'binary').toString('base64');
                                            const mimeType = response.headers['content-type'] || 'image/png';
                                            patchData.avatar = `data:${mimeType};base64,${base64}`;
                                        }

                                        if (modalData.bannerUrl) {
                                            const response = await axios.get(modalData.bannerUrl, { responseType: 'arraybuffer' });
                                            const base64 = Buffer.from(response.data, 'binary').toString('base64');
                                            const mimeType = response.headers['content-type'] || 'image/png';
                                            patchData.banner = `data:${mimeType};base64,${base64}`;
                                        }

                                        if (modalData.bio) patchData.bio = modalData.bio;

                                        await client.rest.patch(
                                            Routes.guildMember(guild.id, '@me'),
                                            { body: patchData }
                                        );
                                    } catch (apiError) {
                                        console.error('API Error updating bot branding:', apiError.message);
                                    }
                                }

                                const successDisplay = new TextDisplayBuilder()
                                    .setContent(`**${client.emoji?.check || '✅'} Successfully Applied Bot Profile Changes!**`);

                                const successContainer = new ContainerBuilder()
                                    .addTextDisplayComponents(successDisplay);

                                await btnInteraction.update({
                                    content: '',
                                    components: [successContainer],
                                    flags: MessageFlags.IsComponentsV2
                                });

                                collector.stop();
                                confirmCollector.stop();

                            } catch (error) {
                                const errorDisplay = new TextDisplayBuilder()
                                    .setContent(`**${client.emoji?.cross || '❌'} Failed To Apply Changes: ${error.message}**`);

                                const errorContainer = new ContainerBuilder()
                                    .addTextDisplayComponents(errorDisplay);

                                await btnInteraction.update({
                                    content: '',
                                    components: [errorContainer],
                                    flags: MessageFlags.IsComponentsV2
                                });
                            }
                        } else if (btnInteraction.customId === 'cancel_branding') {
                            const cancelDisplay = new TextDisplayBuilder()
                                .setContent(`**${client.emoji?.cross || '❌'} Branding Changes Cancelled.**`);

                            const cancelContainer = new ContainerBuilder()
                                .addTextDisplayComponents(cancelDisplay);

                            await btnInteraction.update({
                                content: '',
                                components: [cancelContainer],
                                flags: MessageFlags.IsComponentsV2
                            });

                            collector.stop();
                            confirmCollector.stop();
                        }
                    });

                } catch (error) {
                    console.error('Modal timeout or error:', error);
                }
            } else if (interaction.customId === 'reset_branding') {
                try {
                    const guild = message.guild;
                    const botMember = guild.members.me;

                    await botMember.setNickname(null);

                    try {
                        const { Routes } = require('discord.js');

                        await client.rest.patch(
                            Routes.guildMember(guild.id, '@me'),
                            {
                                body: {
                                    avatar: null,
                                    banner: null,
                                    bio: null
                                }
                            }
                        );
                    } catch (err) {
                        console.error('Error resetting avatar/banner/bio:', err.message);
                    }

                    const resetDisplay = new TextDisplayBuilder()
                        .setContent(`**${client.emoji?.check || '✅'} Successfully Reset Bot Profile To Default!**`);

                    const resetContainer = new ContainerBuilder()
                        .addTextDisplayComponents(resetDisplay);

                    await interaction.update({
                        content: '',
                        components: [resetContainer],
                        flags: MessageFlags.IsComponentsV2
                    });

                    collector.stop();

                } catch (error) {
                    const errorDisplay = new TextDisplayBuilder()
                        .setContent(`**${client.emoji?.cross || '❌'} Failed To Reset: ${error.message}**`);

                    const errorContainer = new ContainerBuilder()
                        .addTextDisplayComponents(errorDisplay);

                    await interaction.update({
                        content: '',
                        components: [errorContainer],
                        flags: MessageFlags.IsComponentsV2
                    });
                }
            }
        });

        collector.on('end', () => {
            msg.edit({ components: [] }).catch(() => { });
        });
    }
};
