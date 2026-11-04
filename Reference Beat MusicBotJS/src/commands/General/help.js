const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
    ComponentType,
    ContainerBuilder,
    SectionBuilder,
    ThumbnailBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags
} = require('discord.js');
const config = require('../../config.js');
const fs = require('fs');
const path = require('path');
const emoji = require("../../emojis");
const { parseEmoji } = require('../../utils/emojiParser.js');

const categoryInfo = {
    'General': {
        emoji: `${emoji.general || '<:emoji_16:1546149586773610496>'}`
    },
    'Music': {
        emoji: `${emoji.music || '<:muscik:1490275609975328779>'}`
    },
    'Playlists': {
        emoji: `${emoji.playlist || '<:bosz:1490275627406725252>'}`
    },
    'Spotify': {
        emoji: `${emoji.spotify || '<a:spotify:1545128552306057317>'}`
    },
    'Filters': {
        emoji: `<:emoji_27:1546149335681728624>`
    },
    'Favourite': {
        emoji: `${emoji.like || '<:icon_11:1490275358443044924>'}`
    },
    'Config': {
        emoji: `${emoji.config || '<:geea:1490275618406006866>'}`
    },
    'Customization': {
        emoji: `${emoji.customization || '🎨'}`
    },
    'Giveaway': {
        emoji: `${emoji.gwy || '<:icon_17:1546429184971112468>'}`
    },
    'Owner': {
        emoji: `${emoji.owner || '<:icon_14:1490275497735753819>'}`
    }
};

const categoryOrder = ['General', 'Music', 'Playlists', 'Spotify', 'Filters', 'Favourite', 'Customization', 'Config', 'Giveaway', 'Owner'];

module.exports = {
    name: 'help',
    category: 'General',
    aliases: ['h'],
    description: 'Shows All Commands With Categories',

    async execute(message, args) {
        const client = message.client;
        const commandName = args[0];
        const commandsPath = path.join(__dirname, '..', '..', 'commands');

        if (commandName) {
            const allCategories = fs.readdirSync(commandsPath)
                .filter(file => fs.statSync(path.join(commandsPath, file)).isDirectory())
                .filter(folder => folder.toLowerCase() !== 'owner');

            let foundCommand = null;
            let commandCategory = null;

            for (const category of allCategories) {
                const categoryPath = path.join(commandsPath, category);
                const commandFiles = fs.readdirSync(categoryPath).filter(file => file.endsWith('.js'));

                for (const file of commandFiles) {
                    const filePath = path.join(categoryPath, file);
                    try {
                        const command = require(filePath);
                        const search = commandName.trim().toLowerCase().split(/\s+/)[0];
                        if (command.name && (command.name.toLowerCase() === search || (command.aliases && command.aliases.includes(search)))) {
                            foundCommand = command;
                            commandCategory = category;
                            break;
                        }
                    } catch (error) {
                        console.error(`Error loading command at ${filePath}:`, error);
                    }
                }
                if (foundCommand) break;
            }

            if (!foundCommand) {
                const errorDisplay = new TextDisplayBuilder()
                    .setContent(`**${emoji.cross} Command \`${commandName}\` Not Found.**`);

                const errorContainer = new ContainerBuilder()
                    .addTextDisplayComponents(errorDisplay);

                return message.channel.send({
                    components: [errorContainer],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            let serverPrefix = '.';
            try {
                const prefixData = client.db.prefixes.get(message.guild.id);
                if (prefixData && prefixData.prefix) {
                    serverPrefix = prefixData.prefix;
                }
            } catch (err) {
            }

            const subSearch = args[1]?.toLowerCase();

            if (foundCommand.name === 'bio' && foundCommand.execute) {
                return foundCommand.execute(message, args.slice(1), message.client, serverPrefix);
            }

            let displayDescription = foundCommand.description || 'No Description Available';
            let displayName = foundCommand.name;
            let displayUsage = foundCommand.usage;
            let displayExample = foundCommand.example;
            let displayAliases = foundCommand.aliases;

            if (subSearch && foundCommand.slashOptions) {
                const sub = foundCommand.slashOptions.find(opt =>
                    opt.type === 1 &&
                    (opt.name.toLowerCase() === subSearch || (opt.aliases && opt.aliases.includes(subSearch)))
                );
                if (sub) {
                    displayName = `${foundCommand.name} ${sub.name}`;
                    displayDescription = sub.description;
                    displayAliases = sub.aliases || [];

                    displayUsage = `${foundCommand.name} ${sub.name}`;
                    if (sub.options) {
                        sub.options.forEach(o => {
                            displayUsage += o.required ? ` <${o.name}>` : ` [${o.name}]`;
                        });
                    }

                    displayExample = `${foundCommand.name} ${sub.name}`;
                    if (sub.options && sub.options.length > 0) {
                        const o = sub.options[0];
                        if (o.type === 8) displayExample += " @Role";
                        else if (o.type === 6) displayExample += " @User";
                        else if (['song', 'query'].includes(o.name)) displayExample += " Imagine Dragons Believer";
                        else displayExample += ` ${o.name}`;
                    }
                }
            }

            const container = new ContainerBuilder();
            container.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`# Command Guide`)
            );
            container.addSeparatorComponents(new SeparatorBuilder());

            let usageStr = `${serverPrefix}${displayName}`;
            if (displayUsage) {
                usageStr = `${serverPrefix}${displayUsage}`;
            } else if (foundCommand.slashOptions && foundCommand.slashOptions.length > 0 && !subSearch) {
                foundCommand.slashOptions.forEach(opt => {
                    usageStr += opt.required ? ` <${opt.name}>` : ` [${opt.name}]`;
                });
            }

            let exampleStr = `${serverPrefix}${displayName}`;
            if (displayExample) {
                exampleStr = `${serverPrefix}${displayExample}`;
            } else if (foundCommand.slashOptions && foundCommand.slashOptions.length > 0 && !subSearch) {
                const opt = foundCommand.slashOptions[0];
                if (['song', 'query'].includes(opt.name)) exampleStr += ' Imagine Dragons Believer';
                else if (opt.name === 'user') exampleStr += ' @User';
                else exampleStr += ` ${opt.name}`;
            }

            const aliases = (displayAliases && displayAliases.length > 0) ? displayAliases.map(a => `\`${a}\``).join(' , ') : 'None';
            const isPremium = Boolean(foundCommand.premium || foundCommand.serverPremium);

            const botAvatar = client.user.displayAvatarURL({ dynamic: true, size: 1024 });

            const commandDetailsDisplay = new TextDisplayBuilder().setContent(
                `## Command: \`${displayName}\`\n` +
                `> - **Description:** ${displayDescription}\n` +
                `> - **Category:** ${commandCategory}\n` +
                `> - **Usage:** \`${usageStr}\`\n` +
                (aliases !== 'None' ? `> - **Aliases:** ${aliases}\n` : '') +
                `> - **Premium:** ${isPremium ? 'Yes' : 'No'}\n` +
                `> - **Example:** \`${exampleStr}\``
            );

            if (botAvatar && typeof botAvatar === 'string' && botAvatar.startsWith('http')) {
                try {
                    const section = new SectionBuilder()
                        .addTextDisplayComponents(commandDetailsDisplay)
                        .setThumbnailAccessory((thumbnail) => thumbnail.setURL(botAvatar));
                    container.addSectionComponents(section);
                } catch {
                    container.addTextDisplayComponents(commandDetailsDisplay);
                }
            } else {
                container.addTextDisplayComponents(commandDetailsDisplay);
            }
            container.addSeparatorComponents(new SeparatorBuilder());

            container.addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    `-# **Syntax Guide:** \`<>\` indicates required parameters • \`[]\` indicates optional parameters\n` +
                    `-# **Prefix for this server:**\`${serverPrefix}\``
                )
            );
            container.addSeparatorComponents(new SeparatorBuilder());

            return message.channel.send({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const isOwner = client.isOwner ? client.isOwner(message.author.id) : (client.config?.ownerID?.includes(message.author.id) || client.owners?.includes(message.author.id));
        const categories = fs.readdirSync(commandsPath)
            .filter(file => fs.statSync(path.join(commandsPath, file)).isDirectory())
            .filter(folder => isOwner || folder.toLowerCase() !== 'owner');

        const categoryData = {};
        for (const category of categories) {
            const categoryPath = path.join(commandsPath, category);
            const commandFiles = fs.readdirSync(categoryPath).filter(file => file.endsWith('.js'));

            categoryData[category] = [];
            for (const file of commandFiles) {
                const filePath = path.join(categoryPath, file);
                try {
                    const command = require(filePath);
                    if (command.name && command.description) {
                        categoryData[category].push({
                            name: command.name,
                            description: command.description,
                            emoji: command.emoji
                        });

                        if (command.subCommands && Array.isArray(command.subCommands)) {
                            command.subCommands.forEach(sub => {
                                categoryData[category].push({
                                    name: `${command.name} ${sub}`,
                                    isSub: true
                                });
                            });
                        }
                    }
                } catch (error) {
                    console.error(`Error loading command at ${filePath}:`, error);
                }
            }
        }

        let totalCommands = 0;
        for (const cat in categoryData) {
            totalCommands += categoryData[cat].length;
        }

        let serverPrefix = config.prefix || '.';
        try {
            const prefixData = client.db?.prefixes?.get(message.guild.id);
            if (prefixData && prefixData.prefix) {
                serverPrefix = prefixData.prefix;
            }
        } catch (err) {
        }

        const botName = message.client.user.username;
        const userName = message.member?.displayName || message.author.displayName || message.author.username;
        const botAvatar = client.user.displayAvatarURL({ dynamic: true, size: 1024 });

        const grandHeader = new TextDisplayBuilder()
            .setContent(`# <:emoji_13:1546149656143331388> ${botName} Help Menu`);

        const headerDisplay = new TextDisplayBuilder()
            .setContent(
                `> <:emoji_7:1546090122037039125> **Total Commands:** \`${totalCommands}\`\n` +
                `> <:emoji_7:1546090122037039125> **Current Version:** \`Beta\`\n` +
                `> <:emoji_7:1546090122037039125> **Made By:** [AFK </>](https://discord.gg/QfjGCTP7eJ)\n` +
                `> <:emoji_7:1546090122037039125> **Server Prefix:** \`${serverPrefix}\``
            );

        const sortedCategories = categories.sort((a, b) => {
            const indexA = categoryOrder.indexOf(a);
            const indexB = categoryOrder.indexOf(b);
            if (indexA === -1 && indexB === -1) return a.localeCompare(b);
            if (indexA === -1) return 1;
            if (indexB === -1) return -1;
            return indexA - indexB;
        });

        const categoryListText = sortedCategories
            .map(cat => {
                const info = categoryInfo[cat] || { emoji: '📁' };
                return `> ${info.emoji} \`:\` **${cat}**`;
            })
            .join('\n');

        const categoriesDisplay = new TextDisplayBuilder()
            .setContent(
                `${categoryListText}`
            );

        const categoryOptions = sortedCategories.map(cat => {
            const info = categoryInfo[cat] || { emoji: '📁' };
            return {
                label: cat,
                value: cat,
                emoji: parseEmoji(info.emoji)
            };
        });

        categoryOptions.unshift({
            label: 'Home',
            value: 'home',
            emoji: parseEmoji('<:home:1436792989136584734>')
        });

        const selectMenu = new StringSelectMenuBuilder()
            .setCustomId('help_menu')
            .setPlaceholder('Select A Category...')
            .addOptions(categoryOptions);

        const menuRow = new ActionRowBuilder().addComponents(selectMenu);

        const supportUrl = client.config?.links?.support || "https://discord.gg/rRT8nSKVya";
        const inviteUrl = client.config?.links?.invite || `https://discord.com/oauth2/authorize?client_id=${client.user.id}&permissions=8&scope=bot%20applications.commands`;

        const linkRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setLabel("Invite Bot")
                .setStyle(ButtonStyle.Link)
                .setURL(inviteUrl),
            new ButtonBuilder()
                .setLabel("Support Server")
                .setStyle(ButtonStyle.Link)
                .setURL(supportUrl)
        );

        const helpContainer = new ContainerBuilder()
            .addTextDisplayComponents(grandHeader)
            .addSeparatorComponents(new SeparatorBuilder());

        if (botAvatar && typeof botAvatar === 'string' && botAvatar.startsWith('http')) {
            try {
                const infoSection = new SectionBuilder()
                    .addTextDisplayComponents(headerDisplay)
                    .setThumbnailAccessory((thumbnail) => thumbnail.setURL(botAvatar));
                helpContainer.addSectionComponents(infoSection);
            } catch {
                helpContainer.addTextDisplayComponents(headerDisplay);
            }
        } else {
            helpContainer.addTextDisplayComponents(headerDisplay);
        }

        helpContainer
            .addSeparatorComponents(new SeparatorBuilder())
            .addTextDisplayComponents(categoriesDisplay)
            .addSeparatorComponents(new SeparatorBuilder())
            .addActionRowComponents(menuRow)
            .addSeparatorComponents(new SeparatorBuilder())
            .addActionRowComponents(linkRow);

        const sentMessage = await message.channel.send({
            components: [helpContainer],
            flags: MessageFlags.IsComponentsV2
        });

        let lastActiveContainer = helpContainer;

        const collector = sentMessage.createMessageComponentCollector({ componentType: ComponentType.StringSelect, time: 120000 });

        collector.on('collect', async interaction => {
            if (interaction.user.id !== message.author.id) {
                const errorDisplay = new TextDisplayBuilder()
                    .setContent(`**${emoji.cross} You Can't Use This Menu.**`);

                const errorContainer = new ContainerBuilder()
                    .addTextDisplayComponents(errorDisplay);

                return interaction.reply({
                    components: [errorContainer],
                    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                });
            }

            const selectedValue = interaction.values[0];

            if (selectedValue === 'home') {
                lastActiveContainer = helpContainer;
                await interaction.update({
                    components: [helpContainer],
                    flags: MessageFlags.IsComponentsV2
                });
                return;
            }

            const selectedCategory = selectedValue;
            const commandsList = categoryData[selectedCategory] || [];

            const categoryHeader = new TextDisplayBuilder()
                .setContent(`# ${categoryInfo[selectedCategory]?.emoji || '📁'} ${selectedCategory}`);

            const categorySubHeader = new TextDisplayBuilder()
                .setContent(`> **There Are ${commandsList.length} Commands** In **${selectedCategory}**. **There’s Plenty To Explore Here, So Take A Little Time To Look Through The Available Commands And See What Catches Your Interest. Whether You're Looking For Something Useful, Fun, Or Simply Want To Explore, Everything You Need Is Right Here.**`)

            const commandsText = commandsList.length > 0
                ? commandsList.map(cmd => `\`${cmd.name}\``).join(' • ')
                : 'No Commands Found';

            const commandsDisplay = new TextDisplayBuilder()
                .setContent(
                    `> **Commands:** ${commandsText}`
                );

            const categoryContainer = new ContainerBuilder()
                .addTextDisplayComponents(categoryHeader)
                .addSeparatorComponents(new SeparatorBuilder());

            if (botAvatar && typeof botAvatar === 'string' && botAvatar.startsWith('http')) {
                try {
                    const catSection = new SectionBuilder()
                        .addTextDisplayComponents(categorySubHeader)
                        .setThumbnailAccessory((thumbnail) => thumbnail.setURL(botAvatar));
                    categoryContainer.addSectionComponents(catSection);
                } catch {
                    categoryContainer.addTextDisplayComponents(categorySubHeader);
                }
            } else {
                categoryContainer.addTextDisplayComponents(categorySubHeader);
            }

            categoryContainer
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(commandsDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addActionRowComponents(menuRow)
                .addSeparatorComponents(new SeparatorBuilder())
                .addActionRowComponents(linkRow);

            lastActiveContainer = categoryContainer;
            await interaction.update({
                components: [categoryContainer],
                flags: MessageFlags.IsComponentsV2
            });
        });

        collector.on('end', () => {
            selectMenu.setDisabled(true);
            selectMenu.setPlaceholder('Help Menu Timed Out');
            sentMessage.edit({ components: [lastActiveContainer] }).catch(() => { });
        });
    }
};
