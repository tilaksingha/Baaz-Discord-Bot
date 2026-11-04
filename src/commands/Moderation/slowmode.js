const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { modLog } = require("../../utils/moderation.js");

// Usage: slowmode <seconds|off> [#channel]  (prefix-only, 0–21600)

module.exports = {
  name: "slowmode",
  aliases: ["slow"],
  description: "Set channel slowmode (0–21600s, or off).",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageChannels],
  botPermissions: [PermissionsBitField.Flags.ManageChannels],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    if (!args[0]) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`slowmode <seconds|off> [#channel]\``)] });
    }
    const channel = message.mentions.channels.first()
      || (args[1] && message.guild.channels.cache.get(args[1]))
      || message.channel;
    if (!channel?.isTextBased()) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Slowmode needs a text channel.`)] });
    }
    const raw = args[0].toLowerCase();
    const seconds = raw === "off" ? 0 : parseInt(raw, 10);
    if (isNaN(seconds) || seconds < 0 || seconds > 21600) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Use a number 0–21600 or \`off\`.`)] });
    }
    try {
      await channel.setRateLimitPerUser(seconds, `slowmode by ${message.author.tag}`);
      await modLog(client, message.guild.id, seconds ? "Slowmode Set" : "Slowmode Removed",
        `> **Channel:** ${channel}\n> **By:** ${message.author.tag}\n> **Delay:** \`${seconds}s\``);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(seconds ? `${tick} | Slowmode in ${channel} set to **${seconds}s**.` : `${tick} | Slowmode in ${channel} removed.`)] });
    } catch (err) {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red")
        .setDescription(`${cross} | Failed: ${err.message?.split("\n")[0]}`)] });
    }
  },
};
