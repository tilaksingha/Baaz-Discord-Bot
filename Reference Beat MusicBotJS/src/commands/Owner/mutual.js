const {
    MessageFlags,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle
} = require("discord.js");

module.exports = {
    name: "mutual",
    aliases: ["mutualservers", "sharedservers"],
    category: "Owner",
    description: "Show Mutual Servers Between The Bot And A User|Bot",
    args: true,
    usage: "<user ID or @mention>",
    owner: true,

    async execute(message, args, client, prefix) {
        const isOwner = client.isOwner ? client.isOwner(message.author.id) : client.owners?.includes(message.author.id);
        if (!isOwner) {
            return;
        }

        if (!args[0]) {
            const helpDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji?.info || "ℹ️"} Usage: \`${prefix}Mutual <User ID or @Mention>\`**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(helpDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const userId = args[0].replace(/[<@!>]/g, '');
        let user;

        try {
            user = await client.users.fetch(userId);
        } catch (error) {
            const errorDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} Could Not Find User With ID: \`${userId}\`**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(errorDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const mutualGuilds = [];

        for (const [guildId, guild] of client.guilds.cache) {
            try {
                const member = await guild.members.fetch(userId).catch(() => null);
                if (member) {
                    mutualGuilds.push({
                        id: guildId,
                        name: guild.name,
                        memberCount: guild.memberCount,
                        ownerId: guild.ownerId
                    });
                }
            } catch (error) {
                continue;
            }
        }

        if (mutualGuilds.length === 0) {
            const infoDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.info} No Mutual Servers Found With ${user.tag} (\`${user.id}\`)**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(infoDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const serversPerPage = 10;
        const pages = Math.ceil(mutualGuilds.length / serversPerPage);
        let currentPage = 0;

        const createContainer = (page) => {
            const start = page * serversPerPage;
            const end = start + serversPerPage;
            const currentServers = mutualGuilds.slice(start, end);

            const headerDisplay = new TextDisplayBuilder()
                .setContent(`**Mutual Servers With ${user.tag} (${mutualGuilds.length}) - Page ${page + 1}/${pages}**`);

            const separator1 = new SeparatorBuilder();

            const serverList = currentServers.map((guild, i) => {
                const position = start + i + 1;
                const ownerTag = guild.ownerId === user.id ? ` [ ${client.emoji.owner} ]` : '';
                return `**\`${position}.\`** \`${guild.name}\`${ownerTag} [ \`${guild.id}\` ] • \`${guild.memberCount}\` Members`;
            }).join('\n');

            const serversDisplay = new TextDisplayBuilder()
                .setContent(serverList);

            return new ContainerBuilder()
                .addTextDisplayComponents(headerDisplay)
                .addSeparatorComponents(separator1)
                .addTextDisplayComponents(serversDisplay);
        };

        const components = [createContainer(currentPage)];

        if (pages > 1) {
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('home')
                    .setEmoji(client.emoji?.home || "<:home:1436792989136584734>")
                    .setStyle(ButtonStyle.Secondary),
                new ButtonBuilder()
                    .setCustomId('prev')
                    .setEmoji(client.emoji?.previous || "<:emoji_29:1454496585432961140>")
                    .setStyle(ButtonStyle.Secondary),
                new ButtonBuilder()
                    .setCustomId('next')
                    .setEmoji(client.emoji?.skip || "<:emoji_15:1454496522224795925>")
                    .setStyle(ButtonStyle.Secondary),
                new ButtonBuilder()
                    .setCustomId('close')
                    .setEmoji(client.emoji?.cross || "<:emoji_8:1454496683198120062>")
                    .setStyle(ButtonStyle.Danger)
            );
            components.push(row);
        }

        const msg = await message.reply({
            components,
            flags: MessageFlags.IsComponentsV2
        });

        if (pages > 1) {
            const collector = msg.createMessageComponentCollector({
                filter: (i) => i.user.id === message.author.id,
                time: 60000
            });

            collector.on('collect', async (interaction) => {
                if (interaction.customId === 'close') {
                    collector.stop();
                    return await interaction.message.delete().catch(() => { });
                } else if (interaction.customId === 'home') {
                    currentPage = 0;
                } else if (interaction.customId === 'prev') {
                    currentPage = (currentPage - 1 + pages) % pages;
                } else if (interaction.customId === 'next') {
                    currentPage = (currentPage + 1) % pages;
                }

                const updatedComponents = [createContainer(currentPage)];
                if (pages > 1) {
                    updatedComponents.push(components[1]);
                }

                await interaction.update({
                    components: updatedComponents,
                    flags: MessageFlags.IsComponentsV2
                });
            });

            collector.on('end', () => {
                const finalComponents = [createContainer(currentPage)];
                msg.edit({ components: finalComponents }).catch(() => { });
            });
        }
    },
};
