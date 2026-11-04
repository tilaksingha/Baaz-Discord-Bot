const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "afk",
    category: "General",
    aliases: ["away"],
    cooldown: 5,
    description: "Set Your Status As AFK With An Optional Reason.",
    usage: "[Reason]",

    async execute(message, args, client, prefix) {
        const reason = args.length ? args.join(" ") : "I'm AFK";
        await this._handleAfk(message, client, reason, false);
    },

    async _handleAfk(context, client, rawReason) {
        const user = context.author;
        const guild = context.guild;
        const member = context.member;

        if (!guild) {
            const errorDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.cross || "❌"} Error\nThis Command Can Only Be Used In A Server.`);
            const container = new ContainerBuilder().addTextDisplayComponents(errorDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2 | (0)
            });
        }

        const reason = (rawReason && rawReason.trim().length > 0)
            ? rawReason.trim().slice(0, 200)
            : "I'm AFK";

        client.db.afk.set(guild.id, user.id, reason);

        // Attempt to update nickname with [AFK] prefix if manageable
        if (member && member.manageable && !member.displayName.startsWith("[AFK] ")) {
            try {
                const newNick = `[AFK] ${member.displayName}`.slice(0, 32);
                await member.setNickname(newNick).catch(() => { });
            } catch { }
        }

        const checkEmoji = client.emoji?.check || "✅";
        const arrowEmoji = client.emoji?.wickarrow || "➤";
        const responseDisplay = new TextDisplayBuilder()
            .setContent(
                `### ${arrowEmoji} ${user.username} Is Now AFK <t:${Math.floor(Date.now() / 1000)}:R> : **${reason}**`
            );

        const container = new ContainerBuilder()
            .addTextDisplayComponents(responseDisplay);

        return context.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
        });
    }
};
