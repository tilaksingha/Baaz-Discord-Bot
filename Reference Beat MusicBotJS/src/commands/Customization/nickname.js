const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "nickname",
    category: "Customization",
    aliases: ["botnick", "setnick", "nick", "botnickname"],
    description: "Customize The Bot's Nickname In This Server.",
    usage: "<New Nickname (Max 32 Characters)> | Reset",
    userPerms: ["ManageGuild"],
    premium: true,
    serverPremium: true,
    cooldown: 5,

    async execute(message, args, client, prefix) {
        const firstArg = args[0]?.toLowerCase();
        const isReset = firstArg === "reset";
        const nickText = isReset ? null : args.join(" ").trim();

        if (!isReset && !nickText) {
            const headerDisplay = new TextDisplayBuilder()
                .setContent(`# ${client.emoji?.info || "🎨"} Bot Nickname Customization`);

            const usageDisplay = new TextDisplayBuilder()
                .setContent(
                    `- ${client.emoji.wickarrow} **\`${prefix}Nickname <New Nickname>\`** [Max 32 Characters]\n` +
                    `- ${client.emoji.wickarrow} **\`${prefix}Nickname Reset\`**`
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

        await this._handleNickname(message, client, nickText, isReset);
    },

    async _handleNickname(context, client, nickText, isReset) {
        const guild = context.guild;
        const botMember = guild?.members?.me;

        if (!botMember) {
            const errDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.cross || "❌"} Error\nCould Not Fetch Bot Member Information.`);
            const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (isReset) {
            try {
                await botMember.setNickname(null);

                const resetDisplay = new TextDisplayBuilder()
                    .setContent(
                        `### ${client.emoji?.check || "✅"} Nickname Reset\n` +
                        `The Bot's Nickname For **${guild.name}** Has Been Reset To Default.`
                    );

                const container = new ContainerBuilder().addTextDisplayComponents(resetDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            } catch (err) {
                const errDisplay = new TextDisplayBuilder()
                    .setContent(`### ${client.emoji?.cross || "❌"} Error\nFailed To Reset Nickname: ${err.message}`);
                const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }
        }

        const trimmed = (nickText || "").trim();
        if (!trimmed) {
            return this.execute(context, [], client, "/");
        }
        if (trimmed.length > 32) {
            const errDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.warn || "⚠️"} Character Limit Exceeded\nNickname Cannot Exceed 32 Characters (Currently ${trimmed.length} Characters).`);
            const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        try {
            await botMember.setNickname(trimmed);

            const successDisplay = new TextDisplayBuilder()
                .setContent(
                    `### ${client.emoji?.check || "✅"} Nickname Updated\n` +
                    `The Bot's Nickname For **${guild.name}** Is Now **\`${trimmed}\`**`
                );

            const container = new ContainerBuilder().addTextDisplayComponents(successDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        } catch (err) {
            const errDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.cross || "❌"} Update Failed\nCould Not Update Nickname: \`${err.message}\``);
            const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }
    }
};
