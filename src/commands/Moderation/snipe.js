const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { getSnipe } = require("../../utils/moderation.js");

// Usage: snipe [#channel]  (prefix-only, last deleted message)

module.exports = {
  name: "snipe",
  aliases: [],
  description: "Show the last deleted message in a channel.",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageMessages],
  botPermissions: [],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const channel = message.mentions.channels.first()
      || (args[0] && message.guild.channels.cache.get(args[0]))
      || message.channel;
    if (!channel?.isTextBased()) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Snipe needs a text channel.`)] });
    }
    const hit = getSnipe(message.guild.id, channel.id);
    if (!hit) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Nothing to snipe in ${channel} (only recent deletes are kept).`)] });
    }
    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setAuthor({ name: hit.authorTag })
      .setDescription(hit.content ? hit.content.slice(0, 2000) : "_[message had no text]_")
      .setFooter({ text: `Sniped • <t:${Math.floor(hit.at / 1000)}:R>` });
    if (hit.attachments) {
      embed.addFields({ name: "Attachments", value: `${hit.attachments} file(s) (not recoverable)`, inline: true });
    }
    return message.reply({ embeds: [embed] });
  },
};
