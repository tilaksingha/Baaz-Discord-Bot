const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "prefix",
    category: "Customization",
    aliases: ["setprefix"],
    description: "Customize The Bot's Prefix In This Server.",
    usage: "<New Prefix (Max 3 Characters)> | reset",
    userPerms: ["ManageGuild"],
    cooldown: 3,

    async execute(message, args, client, prefix) {
        const firstArg = args[0]?.toLowerCase();
        const isReset = firstArg === "reset";
        const newPrefix = isReset ? null : args.join(" ").trim();

        if (!isReset && !newPrefix) {
            const currentPrefixData = client.db.prefixes.get(message.guild.id);
            const activePrefix = currentPrefixData?.prefix || client.prefix;

            const headerDisplay = new TextDisplayBuilder()
                .setContent(`# ${client.emoji?.info || "🎨"} Server Prefix Customization`);

            const usageDisplay = new TextDisplayBuilder()
                .setContent(
                    `- ${client.emoji.wickarrow} **Current Prefix:** \`${activePrefix}\`\n` +
                    `- ${client.emoji.wickarrow} **Set Prefix:** \`${prefix}Prefix <New Prefix>\` [Max 3 Characters]\n` +
                    `- ${client.emoji.wickarrow} **Reset Prefix:** \`${prefix}Prefix Reset\` [Reverts To \`${client.prefix}\`]`
                );

            const footerDisplay = new TextDisplayBuilder()
                .setContent(`-# **Requires Server ManageGuild Permission.**`);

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

        await this._handlePrefix(message, client, newPrefix, isReset, false);
    },

    async _handlePrefix(context, client, newPrefix, isReset) {
        const guild = context.guild;

        if (isReset) {
            client.db.prefixes.delete(guild.id);

            const resetDisplay = new TextDisplayBuilder()
                .setContent(
                    `### ${client.emoji?.check || "✅"} Prefix Reset\n` +
                    `The Prefix For **${guild.name}** Has Been Reset To Default: **\`${client.prefix}\`**`
                );

            const container = new ContainerBuilder().addTextDisplayComponents(resetDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (!newPrefix) {
            return this.execute(context, [], client, "/");
        }

        if (newPrefix.length > 3) {
            const errDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.warn || "⚠️"} Invalid Prefix\nPrefix Cannot Exceed 3 Characters.`);
            const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        client.db.prefixes.set(guild.id, { prefix: newPrefix });

        const successDisplay = new TextDisplayBuilder()
            .setContent(
                `### ${client.emoji?.check || "✅"} Prefix Updated\n` +
                `The Prefix For **${guild.name}** Is Now **\`${newPrefix}\`**`
            );

        const container = new ContainerBuilder().addTextDisplayComponents(successDisplay);
        return context.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    }
};
