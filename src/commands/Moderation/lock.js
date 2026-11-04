const { EmbedBuilder, ChannelType, PermissionsBitField } = require("discord.js");
const { modLog } = require("../../utils/moderation.js");

// Usage: lock [#channel] | unlock [#channel]  (prefix-only)
// Text: SendMessages for @everyone. Voice: Connect for @everyone.

function targetChannel(message, args) {
  return message.mentions.channels.first()
    || (args[1] && message.guild.channels.cache.get(args[1]))
    || message.channel;
}

module.exports = {
  name: "lock",
  aliases: [],
  description: "Lock or unlock a channel.",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageChannels],
  botPermissions: [PermissionsBitField.Flags.ManageChannels],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "lock").toLowerCase();
    if (!["lock", "unlock"].includes(sub)) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`lock [#channel]\` or \`unlock [#channel]\``)] });
    }
    const channel = targetChannel(message, args);
    if (!channel) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Channel not found.`)] });
    }
    const lock = sub === "lock";
    try {
      if (channel.type === ChannelType.GuildVoice) {
        await channel.permissionOverwrites.edit(message.guild.id, { Connect: lock ? false : null });
      } else {
        await channel.permissionOverwrites.edit(message.guild.id, { SendMessages: lock ? false : null });
      }
      await modLog(client, message.guild.id, lock ? "Channel Locked" : "Channel Unlocked",
        `> **Channel:** ${channel}\n> **By:** ${message.author.tag}`);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | ${channel} ${lock ? "locked" : "unlocked"}.`)] });
    } catch (err) {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red")
        .setDescription(`${cross} | Failed: ${err.message?.split("\n")[0]}`)] });
    }
  },
};
