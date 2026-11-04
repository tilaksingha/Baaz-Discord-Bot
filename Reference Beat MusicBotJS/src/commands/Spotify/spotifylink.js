// Spotify Link Command
// Connects User's Spotify Profile To Access Public Playlists

const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ContainerBuilder,
    TextDisplayBuilder,
    SectionBuilder,
    ThumbnailBuilder,
    SeparatorBuilder,
    MessageFlags,
    ComponentType,
} = require("discord.js");

const { spotifyManager } = require("../../utils/SpotifyManager.js");

module.exports = {
    name: "spotifylink",
    category: "Spotify",
    aliases: ["spotify-link", "linkspotify", "link-spotify"],
    cooldown: 5,
    description: "Link Your Spotify Profile To Access Public Playlists",

    async execute(message, args, client, prefix) {
        if (!args || args.length === 0) {
            const linkButton = new ButtonBuilder()
                .setCustomId("open_spotify_modal")
                .setLabel("Enter Spotify URL")
                .setStyle(ButtonStyle.Secondary);

            const buttonRow = new ActionRowBuilder().addComponents(linkButton);
            const usageContainer = this.createUsageContainer(client, buttonRow);

            const msg = await message.reply({
                components: [usageContainer],
                flags: MessageFlags.IsComponentsV2,
            });

            const collector = msg.createMessageComponentCollector({
                componentType: ComponentType.Button,
                time: 120000,
            });

            collector.on("collect", async (interaction) => {
                if (interaction.user.id !== message.author.id) {
                    const errorDisplay = new TextDisplayBuilder()
                        .setContent(`${client.emoji?.cross || "<:emoji_8:1546090120917155880>"} Only ${message.author.username} Can Use This!`);

                    const errorContainer = new ContainerBuilder().addTextDisplayComponents(errorDisplay);

                    return interaction.reply({
                        components: [errorContainer],
                        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
                    });
                }

                if (interaction.customId === "open_spotify_modal") {
                    const modal = new ModalBuilder()
                        .setCustomId("spotify_link_modal")
                        .setTitle("Link Spotify Profile");

                    const urlInput = new TextInputBuilder()
                        .setCustomId("spotify_profile_url")
                        .setLabel("Spotify Profile URL")
                        .setStyle(TextInputStyle.Short)
                        .setPlaceholder("https://open.spotify.com/user/username")
                        .setRequired(true);

                    const modalRow = new ActionRowBuilder().addComponents(urlInput);
                    modal.addComponents(modalRow);

                    await interaction.showModal(modal);

                    try {
                        const modalSubmit = await interaction.awaitModalSubmit({
                            time: 120000,
                            filter: (i) => i.customId === "spotify_link_modal" && i.user.id === message.author.id,
                        });

                        const enteredUrl = modalSubmit.fields.getTextInputValue("spotify_profile_url")?.trim();
                        await modalSubmit.deferUpdate();

                        collector.stop("submitted");

                        return this.handleLink(msg, client, message.author, enteredUrl, true);
                    } catch (err) {
                        // Modal timed out or closed
                    }
                }
            });

            collector.on("end", (collected, reason) => {
                if (reason !== "submitted") {
                    linkButton.setDisabled(true);
                    const disabledRow = new ActionRowBuilder().addComponents(linkButton);
                    const disabledContainer = this.createUsageContainer(client, disabledRow);
                    msg.edit({ components: [disabledContainer], flags: MessageFlags.IsComponentsV2 }).catch(() => { });
                }
            });

            return;
        }

        const profileUrl = args[0];
        return this.handleLink(message, client, message.author, profileUrl);
    },

    async handleLink(context, client, user, profileUrl, isEdit = false) {
        const parsed = spotifyManager.parseSpotifyUrl(profileUrl);
        if (!parsed || parsed.type !== "user") {
            const invalidContainer = this.createInvalidUrlContainer(client);
            return isEdit
                ? context.edit({ components: [invalidContainer], flags: MessageFlags.IsComponentsV2 }).catch(() => { })
                : this.reply(context, invalidContainer);
        }

        const loadingContainer = this.createLoadingContainer(client);
        const sentMessage = isEdit
            ? await context.edit({ components: [loadingContainer], flags: MessageFlags.IsComponentsV2 }).catch(() => context)
            : await this.reply(context, loadingContainer);

        try {
            let userData = await spotifyManager.fetchUserData(profileUrl);
            let playlistCount = 0;

            if (userData) {
                const playlists = await spotifyManager.fetchUserPlaylists(profileUrl);
                playlistCount = playlists ? playlists.length : 0;
            } else {
                userData = {
                    id: parsed.id,
                    displayName: parsed.id,
                    url: profileUrl,
                    images: [],
                };
            }

            client.db.spotify.link(user.id, profileUrl, userData.displayName);

            const successContainer = this.createSuccessContainer(client, userData, playlistCount);
            return isEdit
                ? context.edit({ components: [successContainer], flags: MessageFlags.IsComponentsV2 }).catch(() => { })
                : this.editReply(context, sentMessage, successContainer);
        } catch (error) {
            console.error("[Spotify Link] Error Linking Profile:", error.message);
            const errorContainer = this.createErrorContainer(client, "Could Not Complete Linking Process. Please Try Again Later.");
            return isEdit
                ? context.edit({ components: [errorContainer], flags: MessageFlags.IsComponentsV2 }).catch(() => { })
                : this.editReply(context, sentMessage, errorContainer);
        }
    },

    createUsageContainer(client, buttonRow = null) {
        const container = new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**${client.emoji?.spotify || "<:emoji_36:1546096710122471464>"} Click The Button Below To Link Your Spotify Profile.**`
            ),
        );

        if (buttonRow) {
            container.addSeparatorComponents(new SeparatorBuilder());
            container.addActionRowComponents(buttonRow);
        }

        return container;
    },

    createLoadingContainer(client) {
        return new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**${client.emoji.load || "⏳"} Connecting To Spotify API. Please Wait.**`
            ),
        );
    },

    createInvalidUrlContainer(client) {
        return new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**${client.emoji.cross || "❌"} Please Provide A Valid Spotify Profile URL.**`
            ),
        );
    },

    createNotFoundContainer(client) {
        return new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**${client.emoji.cross || "❌"} Spotify Profile Not Found Or Not Accessible.**`
            ),
        );
    },

    createSuccessContainer(client, userData, playlistCount) {
        const name = userData?.displayName ? ` (\`${userData.displayName}\`)` : "";
        return new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**${client.emoji.check || "✅"} Successfully Linked Spotify Profile${name} • \`${playlistCount} Playlists\` Found.**`
            ),
        );
    },

    createErrorContainer(client, message) {
        return new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**${client.emoji.cross || "❌"} ${message}**`
            ),
        );
    },

    async reply(context, container) {
        const payload = {
            components: [container],
            flags: MessageFlags.IsComponentsV2,
        };

        if (context.deferred) {
            return await context.editReply(payload);
        } else if (context.replied) {
            return await context.followUp(payload);
        } else if (typeof context.reply === "function") {
            return await context.reply(payload);
        } else if (context.channel && typeof context.channel.send === "function") {
            return await context.channel.send(payload);
        }
    },

    async editReply(context, sentMessage, container) {
        const payload = {
            components: [container],
            flags: MessageFlags.IsComponentsV2,
        };

        if (sentMessage && typeof sentMessage.edit === "function") {
            return await sentMessage.edit(payload).catch(() => { });
        } else if (context.editReply) {
            return await context.editReply(payload).catch(() => { });
        }
    },
};
