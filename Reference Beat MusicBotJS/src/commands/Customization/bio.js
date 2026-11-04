const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags,
    Routes
} = require("discord.js");

module.exports = {
    name: "bio",
    category: "Customization",
    aliases: ["botbio", "setbio", "aboutme"],
    description: "Customize The Bot's Server Bio / About Me In This Server.",
    usage: "<Bio Text (Max 190 Characters)> | Reset",
    userPerms: ["ManageGuild"],
    premium: true,
    serverPremium: true,
    cooldown: 5,

    async execute(message, args, client, prefix) {
        const firstArg = args[0]?.toLowerCase();
        const isReset = firstArg === "reset";
        const text = isReset ? null : args.join(" ");

        if (!isReset && !text) {
            const headerDisplay = new TextDisplayBuilder()
                .setContent(`# ${client.emoji?.info || "🎨"} Bot Bio Customization`);

            const usageDisplay = new TextDisplayBuilder()
                .setContent(
                    `- ${client.emoji.wickarrow} **\`${prefix}Bio <New Bio Text>\`**\n` +
                    `- ${client.emoji.wickarrow} **\`${prefix}Bio Reset\`**`
                );

            const footerDisplay = new TextDisplayBuilder()
                .setContent(`-# **Requires Server ManageGuild Permission & Server Premium.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(headerDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(usageDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(footerDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        await this._handleBio(message, client, text, isReset, false);
    },

    async _handleBio(context, client, bioText, isReset) {
        const guild = context.guild;

        if (isReset) {
            try {
                await client.rest.patch(
                    Routes.guildMember(guild.id, "@me"),
                    { body: { bio: null } }
                );

                const resetDisplay = new TextDisplayBuilder()
                    .setContent(
                        `### ${client.emoji?.check || "✅"} Bio Reset\n` +
                        `The Bot's Server Bio For **${guild.name}** Has Been Reset To Default.`
                    );

                const container = new ContainerBuilder().addTextDisplayComponents(resetDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            } catch (err) {
                const errDisplay = new TextDisplayBuilder()
                    .setContent(`### ${client.emoji?.cross || "❌"} Error\nFailed To Reset Bio: ${err.message}`);
                const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }
        }

        const trimmed = (bioText || "").trim();
        if (!trimmed) {
            return this.execute(context, [], client, "/");
        }
        if (trimmed.length > 190) {
            const errDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.warn || "⚠️"} Character Limit Exceeded\nBio Cannot Exceed 190 Characters (Currently ${trimmed.length} Characters).`);
            const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        try {
            await client.rest.patch(
                Routes.guildMember(guild.id, "@me"),
                { body: { bio: trimmed } }
            );

            const successDisplay = new TextDisplayBuilder()
                .setContent(
                    `### ${client.emoji?.check || "✅"} Bio Updated\n` +
                    `The Bot's Bio For **${guild.name}** Has Been Updated Successfully!\n\n` +
                    `> ${trimmed}`
                );

            const container = new ContainerBuilder().addTextDisplayComponents(successDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        } catch (err) {
            let errorMsg = err.message;
            if (err.response?.data?.message) {
                errorMsg = err.response.data.message;
            }

            const errDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.cross || "❌"} Update Failed\nCould Not Update Bio: \`${errorMsg}\``);
            const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }
    }
};
