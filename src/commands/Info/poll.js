// Phase 7 — poll (prefix-only). Ported from Olympus general.py poll,
// unicode ✅❌ (their custom YES/No emojis don't exist here).

const { EmbedBuilder, PermissionsBitField } = require("discord.js");

module.exports = {
  name: "poll",
  aliases: ["vote-poll", "ask"],
  description: "Post a yes/no vote with reactions.",
  category: "Info",
  cooldown: 10,

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const question = args.join(" ").slice(0, 1000);
      if (!question) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Give me something to ask: \`poll Should we raid Friday?\``)] });
      }
      if (!message.guild.members.me.permissionsIn(message.channel).has(PermissionsBitField.Flags.AddReactions)) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | I need **Add Reactions** here for polls.`)] });
      }
      const msg = await message.channel.send({ embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle(`📊 Poll by ${message.author.username}`)
        .setDescription(question)
        .setFooter({ text: "React to vote", iconURL: message.author.displayAvatarURL() })
        .setTimestamp()] });
      await msg.react("✅").catch(() => {});
      await msg.react("❌").catch(() => {});
    } catch (err) {
      console.error("[POLL]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
