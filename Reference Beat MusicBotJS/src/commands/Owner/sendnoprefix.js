const { MessageFlags, ContainerBuilder, TextDisplayBuilder } = require("discord.js");
const sendNoPrefixEmbed = require("../../utils/sendNoPrefixEmbed");

module.exports = {
  name: "sendnoprefix",
  aliases: ["sendclaim", "npembed", "claimembed"],
  category: "Owner",
  description: "Send or refresh the 7-day free No-Prefix claim embed",
  args: false,
  usage: "[#channel | channelId]",
  owner: true,

  async execute(message, args, client, prefix) {
    const isOwner = client.isOwner
      ? client.isOwner(message.author.id)
      : client.owners?.includes(message.author.id);

    if (!isOwner) return;

    let targetChannel =
      message.mentions.channels.first() ||
      (args[0] ? client.channels.cache.get(args[0]) || await client.channels.fetch(args[0]).catch(() => null) : null) ||
      (client.config.noprefix_claim_channel ? client.channels.cache.get(client.config.noprefix_claim_channel) || await client.channels.fetch(client.config.noprefix_claim_channel).catch(() => null) : null) ||
      message.channel;

    if (!targetChannel || !targetChannel.isTextBased()) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji?.warn || "⚠️"} Target channel not found or not text-based.**`);

      const container = new ContainerBuilder().addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
    }

    const result = await sendNoPrefixEmbed(client, targetChannel.id);

    if (result) {
      const successDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji?.check || "✅"} Successfully sent No-Prefix claim embed to ${targetChannel}!**`);

      const container = new ContainerBuilder().addTextDisplayComponents(successDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
    } else {
      const failDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji?.cross || "❌"} Failed to send No-Prefix claim embed to ${targetChannel}. Check bot permissions.**`);

      const container = new ContainerBuilder().addTextDisplayComponents(failDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
    }
  },
};
