const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, PermissionsBitField } = require("discord.js");
const { modLog } = require("../../utils/moderation.js");

// Usage: nuke [#channel]  (prefix-only, button confirm)
// Clones the channel (permissions/topic/settings), deletes the original.

module.exports = {
  name: "nuke",
  aliases: [],
  description: "Clone + delete a channel (fresh start, confirm required).",
  category: "Moderation",
  cooldown: 10,
  userPermissions: [PermissionsBitField.Flags.ManageChannels],
  botPermissions: [PermissionsBitField.Flags.ManageChannels],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const channel = message.mentions.channels.first()
      || (args[0] && message.guild.channels.cache.get(args[0]))
      || message.channel;
    if (!channel || !channel.isTextBased() || channel.isThread()) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Nuke needs a normal text/voice channel.`)] });
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("nuke_yes").setLabel("Nuke it").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId("nuke_no").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
    );
    const ask = await message.reply({
      embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${client.emoji.warn} | Nuke ${channel}? All messages will be **permanently deleted**.`)],
      components: [row],
    }).catch(() => null);
    if (!ask) return;

    const decision = await ask.awaitMessageComponent({
      componentType: ComponentType.Button,
      filter: (i) => i.user.id === message.author.id,
      time: 20000,
    }).catch(() => null);
    await ask.delete().catch(() => {});
    if (!decision || decision.customId === "nuke_no") return;
    try { await decision.deferUpdate().catch(() => {}); } catch {}

    try {
      const clone = await channel.clone({ reason: `nuke by ${message.author.tag}` });
      await clone.setPosition(channel.position).catch(() => {});
      const oldId = channel.id;
      const oldName = channel.name;
      await channel.delete(`nuke by ${message.author.tag}`).catch(() => null);
      await modLog(client, message.guild.id, "Channel Nuked",
        `> **Channel:** \`#${oldName}\` (\`${oldId}\`)\n> **By:** ${message.author.tag}`);
      await clone.send({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Channel nuked by ${message.author}.`)] }).catch(() => {});
    } catch (err) {
      return message.channel.send({ embeds: [new EmbedBuilder().setColor("Red")
        .setDescription(`${cross} | Nuke failed: ${err.message?.split("\n")[0]}`)] }).catch(() => {});
    }
  },
};
