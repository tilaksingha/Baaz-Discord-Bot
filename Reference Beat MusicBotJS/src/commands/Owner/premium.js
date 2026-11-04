const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags
} = require("discord.js");

function parseDuration(str) {
    if (!str || ["lifetime", "perm", "permanent", "forever", "inf", "infinite"].includes(str.toLowerCase())) {
        return null;
    }
    const match = str.match(/^(\d+)\s*(h|d|w|m|mo|y)$/i);
    if (!match) return false;
    const val = parseInt(match[1], 10);
    const unit = match[2].toLowerCase();
    switch (unit) {
        case "h": return val * 3600 * 1000;
        case "d": return val * 86400 * 1000;
        case "w": return val * 7 * 86400 * 1000;
        case "m":
        case "mo": return val * 30 * 86400 * 1000;
        case "y": return val * 365 * 86400 * 1000;
        default: return false;
    }
}

module.exports = {
    name: "premium",
    aliases: ["guildpremium", "gpremium", "serverpremium"],
    category: "Owner",
    description: "Manage Server Premium Access For The Bot.",
    owner: true,
    usage: "<add/remove/status/list/checknow/testwarn> [guildId] [duration (e.g. 30d, 1y, lifetime)]",

    async execute(message, args, client, prefix) {
        const isOwner = client.isOwner ? client.isOwner(message.author.id) : (client.owners?.includes(message.author.id) || client.config?.ownerID?.includes(message.author.id));
        if (!isOwner) {
            return;
        }

        const action = args[0]?.toLowerCase();
        if (!action || !["add", "remove", "status", "check", "list", "checknow", "testwarn"].includes(action)) {
            const usageDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji?.info || "👑"} Usage: \`${prefix}Premium <Add|Remove|Status|List|CheckNow|TestWarn> [Guild ID] [Duration]\`**`);

            const container = new ContainerBuilder().addTextDisplayComponents(usageDisplay);
            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (action === "checknow") {
            const { checkGuildPremiumWarnings, cleanExpiredGuildPremiums } = require("../../events/Client/PremiumChecks");
            await checkGuildPremiumWarnings(client);
            await cleanExpiredGuildPremiums(client);
            const doneDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji?.check || "✅"} Manually Triggered Premium Expiration & 24h Warning Checks.**`);
            const container = new ContainerBuilder().addTextDisplayComponents(doneDisplay);
            return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }

        if (action === "list") {
            return this._handleAction(message, client, "list", null, null, false);
        }

        const targetGuildId = args[1] || (["status", "testwarn"].includes(action) ? message.guild?.id : null);
        const duration = args[2] || null;

        return this._handleAction(message, client, action, targetGuildId, duration, false);
    },

    async _handleAction(context, client, action, guildId, durationStr) {
        const user = context.author;

        if (action === "list") {
            const list = client.db.guildPremium.list();
            if (!list.length) {
                const emptyDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji?.info || "ℹ️"} No Servers Currently Have Active Premium.**`);
                const container = new ContainerBuilder().addTextDisplayComponents(emptyDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            const headerDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji?.check || "⭐"} Premium Servers (${list.length})**`);

            const lines = list.map((item, index) => {
                const guild = client.guilds?.cache?.get(item.guildId);
                const name = guild ? guild.name : "Unknown Server";
                const expireText = item.expiresAt ? `<t:${Math.floor(item.expiresAt / 1000)}:R>` : "Lifetime";
                return `**\`${index + 1}.\`** \`${item.guildId}\` | **${name}** • Expires: ${expireText}`;
            }).join("\n");

            const listDisplay = new TextDisplayBuilder().setContent(lines);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(headerDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(listDisplay);

            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (!guildId || !/^\d{17,20}$/.test(guildId)) {
            const errorDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji?.cross || "❌"} Please Provide A Valid 17-20 Digit Discord Server ID.**`);
            const container = new ContainerBuilder().addTextDisplayComponents(errorDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const targetGuild = client.guilds?.cache?.get(guildId);
        const serverName = targetGuild ? `**${targetGuild.name}** (\`${guildId}\`)` : `\`${guildId}\``;

        if (action === "add") {
            const parsed = parseDuration(durationStr);
            if (parsed === false) {
                const errDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji?.cross || "❌"} Invalid Duration. Formats: \`7d\`, \`30d\`, \`3m\`, \`1y\`, Or \`Lifetime\`.**`);
                const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            const current = client.db.guildPremium.get(guildId);
            const baseTime = (current?.expiresAt && current.expiresAt > Date.now())
                ? current.expiresAt
                : Date.now();
            const expiresAt = parsed ? baseTime + parsed : null;

            client.db.guildPremium.set(guildId, {
                addedBy: user.id,
                addedAt: Date.now(),
                expiresAt,
                warned24h: false
            });

            const expireDisplay = expiresAt
                ? `<t:${Math.floor(expiresAt / 1000)}:R>`
                : "Lifetime";

            const successDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji?.check || "⭐"} Granted Premium To ${serverName} | Expires: ${expireDisplay}**`);

            const container = new ContainerBuilder().addTextDisplayComponents(successDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (action === "remove") {
            if (!client.db.guildPremium.isPremium(guildId)) {
                const notPremDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji?.info || "ℹ️"} Server ${serverName} Does Not Have Active Premium.**`);
                const container = new ContainerBuilder().addTextDisplayComponents(notPremDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            client.db.guildPremium.delete(guildId);
            const removeDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji?.check || "✅"} Revoked Premium Access From ${serverName}.**`);
            const container = new ContainerBuilder().addTextDisplayComponents(removeDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (action === "status" || action === "check") {
            const data = client.db.guildPremium.get(guildId);
            if (!data) {
                const notPremDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji?.info || "ℹ️"} Server ${serverName} Does Not Have Active Premium.**`);
                const container = new ContainerBuilder().addTextDisplayComponents(notPremDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            const expireDisplay = data.expiresAt
                ? `<t:${Math.floor(data.expiresAt / 1000)}:F> (<t:${Math.floor(data.expiresAt / 1000)}:R>)`
                : "Lifetime";

            const timeLeft = data.expiresAt ? data.expiresAt - Date.now() : null;
            let warnStatus = "N/A (Lifetime)";
            if (data.expiresAt) {
                if (data.warned24h) {
                    warnStatus = "Sent (24h Alert Delivered)";
                } else if (timeLeft && timeLeft <= 24 * 60 * 60 * 1000 && timeLeft > 0) {
                    warnStatus = "Pending (Expiring within 24h)";
                } else {
                    warnStatus = "Not yet (More than 24h remaining)";
                }
            }

            const statusDetails = [
                `- ${client.emoji?.wickarrow || "▸"} **Server:** ${serverName}`,
                `- ${client.emoji?.wickarrow || "▸"} **Status:** Active`,
                `- ${client.emoji?.wickarrow || "▸"} **Expires:** ${expireDisplay}`,
                `- ${client.emoji?.wickarrow || "▸"} **24h Expiration Alert:** \`${warnStatus}\``,
                data.addedBy ? `- ${client.emoji?.wickarrow || "▸"} **Added By:** <@${data.addedBy}> (\`${data.addedBy}\`)` : null
            ].filter(Boolean).join("\n");

            const headerDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.check || "⭐"} Server Premium Status`);

            const statusDisplay = new TextDisplayBuilder()
                .setContent(statusDetails);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(headerDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(statusDisplay);

            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (action === "testwarn") {
            const targetGuild = client.guilds?.cache?.get(guildId);
            if (!targetGuild) {
                const errDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji?.cross || "❌"} Could not find server \`${guildId}\` in client cache.**`);
                const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
                return context.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
            }

            const current = client.db.guildPremium.get(guildId) || {
                guildId,
                addedBy: user.id,
                addedAt: Date.now(),
                expiresAt: Date.now() + 23 * 3600 * 1000,
                warned24h: false
            };

            // Set temporary 23-hour expiration if none exists so findExpiringSoon picks it up
            if (!current.expiresAt || current.warned24h) {
                client.db.guildPremium.set(guildId, {
                    ...current,
                    expiresAt: current.expiresAt || (Date.now() + 23 * 3600 * 1000),
                    warned24h: false
                });
            }

            const { checkGuildPremiumWarnings } = require("../../events/Client/PremiumChecks");
            await checkGuildPremiumWarnings(client);

            const testDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji?.check || "✅"} Sent 24-Hour Expiration Notice to Server Owner & Admins of \`${targetGuild.name}\`!**`);
            const container = new ContainerBuilder().addTextDisplayComponents(testDisplay);
            return context.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }
    }
};
