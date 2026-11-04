const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const { getVolume, setVolumeWithFailover, shortNodeError } = require("../../utils/lavalink.js");

module.exports = {
  name: "volume",
  aliases: ["vol", "v"],
  description: `Control the volume of the song.`,
  category: "Music",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  dj: true,

  run: async (client, message, args, prefix, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | There's no active music player right now.\nPlay something first to adjust volume.`);
      return message.reply({ embeds: [embed] });
    }

    if (!args[0]) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${tick} | The current volume is set to **${getVolume(player)}%**.\nUse \`${prefix}volume <amount>\` to change it.`);
      return message.reply({ embeds: [embed] });
    }

    const amount = parseInt(args[0]);
    if (isNaN(amount) || amount < 1 || amount > 200) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | Please enter a valid number between **1** and **200**.`);
      return message.reply({ embeds: [embed] });
    }

    if (getVolume(player) === amount) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | Volume is already set to **${amount}%**.\nNo change needed.`);
      return message.reply({ embeds: [embed] });
    }

    try {
      await setVolumeWithFailover(client, player, amount);
    } catch (err) {
      console.error("[VOLUME] failed:", shortNodeError(err));
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | Lavalink node is temporarily unreachable. Please try again in a moment.`);
      return message.reply({ embeds: [embed] });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | Volume successfully updated to **${amount}%**.\nEnjoy your music at the perfect level!`);

    return message.reply({ embeds: [embed] });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("volume")
    .setDescription("Control the volume of the song.")
    .addIntegerOption((o) =>
      o.setName("level")
        .setDescription("Volume level 1-200 (omit to show current)")
        .setRequired(false)
        .setMinValue(1)
        .setMaxValue(200)
    ),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | There's no active music player right now.\nPlay something first to adjust volume.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const amount = interaction.options.getInteger("level");
    if (amount === null || amount === undefined) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${tick} | The current volume is set to **${getVolume(player)}%**.\nUse \`/volume level:<amount>\` to change it.`);
      return interaction.reply({ embeds: [embed] });
    }

    if (amount < 1 || amount > 200) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | Please enter a valid number between **1** and **200**.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (getVolume(player) === amount) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | Volume is already set to **${amount}%**.\nNo change needed.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    try {
      await setVolumeWithFailover(client, player, amount);
    } catch (err) {
      console.error("[VOLUME] failed:", shortNodeError(err));
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | Lavalink node is temporarily unreachable. Please try again in a moment.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | Volume successfully updated to **${amount}%**.\nEnjoy your music at the perfect level!`);

    return interaction.reply({ embeds: [embed] });
  },
};