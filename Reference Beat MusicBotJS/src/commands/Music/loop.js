const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "loop",
    aliases: ["loop"],
    category: "Music",
    cooldown: 3,
    description: "Toggle Music Loop",
    botPrams: ["EmbedLinks"],
    player: true,
    inVoiceChannel: true,
    sameVoiceChannel: true,
    slashOptions: [
        {
            name: "enable",
            description: "Enable Music Loop",
            type: 1,
            options: [
                {
                    name: "mode",
                    description: "Select Loop Mode",
                    type: 3,
                    required: true,
                    choices: [
                        { name: "Track", value: "track" },
                        { name: "Queue", value: "queue" }
                    ]
                }
            ]
        },
        {
            name: "disable",
            description: "Disable Music Loop",
            type: 1
        }
    ],

    async slashExecute(interaction, client) {
        const interactionWrapper = {
            guild: interaction.guild,
            channel: interaction.channel,
            author: interaction.user,
            member: interaction.member,
            createdTimestamp: interaction.createdTimestamp,
            reply: async (options) => {
                if (interaction.deferred) {
                    return await interaction.editReply(options);
                } else if (interaction.replied) {
                    return await interaction.followUp(options);
                } else {
                    return await interaction.reply(options);
                }
            },
        };

        const subcommand = interaction.options.getSubcommand();
        const mode = interaction.options.getString("mode");
        const args = [subcommand];
        if (mode) args.push(mode);

        const prefix = client.prefix;
        return this.execute(interactionWrapper, args, client, prefix);
    },

    async execute(message, args, client, prefix) {
        const player = client.manager.players.get(message.guild.id);

        if (!player.queue.current) {
            const errorDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} Play A Song First.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(errorDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        let targetMode = null;

        if (args[0]) {
            const action = args[0].toLowerCase();
            if (action === "disable" || action === "off" || action === "none") {
                targetMode = "none";
            } else if (action === "track" || action === "song" || action === "current") {
                targetMode = "track";
            } else if (action === "queue" || action === "q" || action === "all") {
                targetMode = "queue";
            } else if (action === "enable") {
                const subMode = args[1]?.toLowerCase();
                if (subMode === "track" || subMode === "queue") {
                    targetMode = subMode;
                } else {
                    targetMode = "track";
                }
            }
        }

        if (!targetMode) {
            const currentLoop = player.loop || "none";
            if (currentLoop === "none") {
                targetMode = "track";
            } else if (currentLoop === "track") {
                targetMode = "queue";
            } else {
                targetMode = "none";
            }
        }

        if (typeof player.setLoop === "function") {
            player.setLoop(targetMode);
        } else {
            player.loop = targetMode;
        }

        try {
            const { updateNowPlayingButtons } = require("../../events/Players/playerStart");
            if (updateNowPlayingButtons) {
                updateNowPlayingButtons(client, player, player.paused || false);
            }
        } catch { }

        const loopLabel = targetMode === "none" ? "Disabled" : targetMode === "track" ? "Track Loop" : "Queue Loop";

        const loopDisplay = new TextDisplayBuilder()
            .setContent(
                `# Loop Enabled & **Current Mode:** \`${loopLabel}\`\n`
            );

        const loopContainer = new ContainerBuilder()
            .addTextDisplayComponents(loopDisplay);

        return message.reply({
            components: [loopContainer],
            flags: MessageFlags.IsComponentsV2
        });
    },
};

