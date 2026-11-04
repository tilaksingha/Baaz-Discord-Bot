const { MessageFlags, SlashCommandBuilder } = require("discord.js");
const Badge = require("../../models/BadgeSchema"); // Adjust path as needed

const badgeEmojiMap = {
    "Owner": "<:check:1466333427304497153>"
};

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (owner cleanup, keep for later restore) — prefix run kept
    name: "add-badge",
    description: "Add a badge to a user",
    category: "Badges",
    ownerOnly: true, 
    run: async (client, message, args) => {
        const member = message.mentions.users.first();
        const badge = args[1];

        if (!member || !badge) {
            return message.channel.send(`${client.emoji.cross} | Please mention a user and specify a badge.`);
        }

        const badgeList = Object.keys(badgeEmojiMap);

        if (!badgeList.includes(badge)) {
            return message.channel.send(`Invalid badge. Available badges: ${badgeList.join(", ")}`);
        }

        let userBadges = await Badge.findOne({ userId: member.id });

        const emojiBadge = `${badgeEmojiMap[badge]}・${badge}`;

        if (!userBadges) {
            userBadges = new Badge({ userId: member.id, badges: [emojiBadge] });
        } else if (userBadges.badges.includes(emojiBadge)) {
            return message.channel.send(`${client.emoji.cross} | User already has this badge.`);
        } else {
            userBadges.badges.push(emojiBadge);
        }

        await userBadges.save();
        return message.channel.send(`${client.emoji.tick} | Badge **${emojiBadge}** has been added to **${member.tag}**.`);
    },

    // ---------- slash path ----------
    data: new SlashCommandBuilder()
        .setName("add-badge")
        .setDescription("Add a badge to a user")
        .addUserOption((o) => o.setName("user").setDescription("User to give the badge to").setRequired(true))
        .addStringOption((o) => o.setName("badge").setDescription("Badge name").setRequired(true)),

    slashRun: async (client, interaction) => {
        const owners = client.config.ownerIDS || [];
        if (owners.length && !owners.includes(interaction.user.id)) {
            return interaction.reply({ content: `${client.emoji?.cross || "�"} | You are not authorized to use this command.`, flags: MessageFlags.Ephemeral });
        }
        await interaction.deferReply();
        const member = interaction.options.getUser("user");
        const badge = interaction.options.getString("badge");

        if (!member || !badge) {
            return interaction.editReply(`${client.emoji.cross} | Please mention a user and specify a badge.`);
        }

        const badgeList = Object.keys(badgeEmojiMap);

        if (!badgeList.includes(badge)) {
            return interaction.editReply(`Invalid badge. Available badges: ${badgeList.join(", ")}`);
        }

        let userBadges = await Badge.findOne({ userId: member.id });

        const emojiBadge = `${badgeEmojiMap[badge]}・${badge}`;

        if (!userBadges) {
            userBadges = new Badge({ userId: member.id, badges: [emojiBadge] });
        } else if (userBadges.badges.includes(emojiBadge)) {
            return interaction.editReply(`${client.emoji.cross} | User already has this badge.`);
        } else {
            userBadges.badges.push(emojiBadge);
        }

        await userBadges.save();
        return interaction.editReply(`${client.emoji.tick} | Badge **${emojiBadge}** has been added to **${member.tag}**.`);
    }
};
