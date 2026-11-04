const { MessageFlags, SlashCommandBuilder } = require("discord.js");
const Badge = require("../../models/BadgeSchema"); // Adjust path as needed

const badgeEmojiMap = {
    "Owner": "<:check:1466333427304497153>"
};

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (owner cleanup, keep for later restore) — prefix run kept
    name: "remove-badge",
    description: "Remove a badge from a user",
    category: "Badges",
    ownerOnly: true, // Only authorized users can use this command
    run: async (client, message, args) => {
        const member = message.mentions.users.first();
        const badge = args[1];

        if (!member || !badge) {
            return message.channel.send("Please mention a user and specify a badge.");
        }

        let userBadges = await Badge.findOne({ userId: member.id });

        const emojiBadge = `${badgeEmojiMap[badge]}・${badge}`;

        if (!userBadges || !userBadges.badges.includes(emojiBadge)) {
            return message.channel.send("User does not have this badge.");
        }

        userBadges.badges = userBadges.badges.filter(b => b !== emojiBadge);
        await userBadges.save();

        return message.channel.send(`Badge **${emojiBadge}** has been removed from **${member.tag}**.`);
    },

    // ---------- slash path ----------
    data: new SlashCommandBuilder()
        .setName("remove-badge")
        .setDescription("Remove a badge from a user")
        .addUserOption((o) => o.setName("user").setDescription("User to remove the badge from").setRequired(true))
        .addStringOption((o) => o.setName("badge").setDescription("Badge name").setRequired(true)),

    slashRun: async (client, interaction) => {
        const owners = client.config.ownerIDS || [];
        if (owners.length && !owners.includes(interaction.user.id)) {
            return interaction.reply({ content: "� You are not authorized to use this command.", flags: MessageFlags.Ephemeral });
        }
        await interaction.deferReply();
        const member = interaction.options.getUser("user");
        const badge = interaction.options.getString("badge");

        if (!member || !badge) {
            return interaction.editReply("Please mention a user and specify a badge.");
        }

        let userBadges = await Badge.findOne({ userId: member.id });

        const emojiBadge = `${badgeEmojiMap[badge]}・${badge}`;

        if (!userBadges || !userBadges.badges.includes(emojiBadge)) {
            return interaction.editReply("User does not have this badge.");
        }

        userBadges.badges = userBadges.badges.filter(b => b !== emojiBadge);
        await userBadges.save();

        return interaction.editReply(`Badge **${emojiBadge}** has been removed from **${member.tag}**.`);
    }
};
