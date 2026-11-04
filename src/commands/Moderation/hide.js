const { ChannelType, EmbedBuilder, PermissionsBitField } = require("discord.js");
const { modLog } = require("../../utils/moderation.js");

// Usage: hide [#channel] | unhide [#channel]  (prefix-only)
// Toggles ViewChannel for @everyone.

function targetChannel(message, args) {
  return message.mentions.channels.first()
    || (args[1] && message.guild.channels.cache.get(args[1]))
    || message.channel;
}

module.exports = {
  name: "hide",
  aliases: [],
  description: "Hide or unhide a channel from @everyone.",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageChannels],
  botPermissions: [PermissionsBitField.Flags.ManageChannels],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "hide").toLowerCase();
    if (!["hide", "unhide"].includes(sub)) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`hide [#channel]\` or \`unhide [#channel]\``)] });
    }
    const channel = targetChannel(message, args);
    if (!channel || channel.type === ChannelType.GuildCategory) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Channel not found (categories can't be hidden this way).`)] });
    }
    const hide = sub === "hide";
    try {
      await channel.permissionOverwrites.edit(message.guild.id, { ViewChannel: hide ? false : null });
      await modLog(client, message.guild.id, hide ? "Channel Hidden" : "Channel Unhidden",
        `> **Channel:** ${channel}\n> **By:** ${message.author.tag}`);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | ${channel} ${hide ? "hidden from @everyone" : "visible again"}.`)] });
    } catch (err) {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red")
        .setDescription(`${cross} | Failed: ${err.message?.split("\n")[0]}`)] });
    }
  },
};
