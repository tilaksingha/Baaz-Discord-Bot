const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");
const { noprefixPanel } = require("../../utils/trialPanels.js");
const { distributePanel } = require("../../utils/noPrefixDest.js");

// Trial redemption is handled persistently in src/handlers/buttonHandler.js
// (wired via interactionCreate.js), so posted panels keep working after restarts.
function buildNoprefixPanel(client) {
  const btn = new ButtonBuilder()
    .setCustomId("redeem_noprefix")
    .setLabel("Try Now")
    .setStyle(ButtonStyle.Primary);

  return { embeds: [noprefixPanel(client)], components: [new ActionRowBuilder().addComponents(btn)] };
}

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (owner cleanup, keep for later restore) — prefix run kept
  name: "sendnoprefix",
  aliases: ["npbutton"],
  category: "owner",
  description: "Post the No Prefix reward panel",
  ownerOnly: true,

  run: async (client, message) => {
    const owners = client.config.ownerIDS || ["761459615408979989"];
    if (!owners.includes(message.author.id)) return;

    const results = await distributePanel(client, buildNoprefixPanel(client));
    const ok = results.filter((r) => r.ok);
    const failed = results.filter((r) => !r.ok);

    if (!results.length) {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription("No destination available. Register one with `.noprefixsend add <channelId>`.")] });
    }

    const lines = [
      `${ok.length} destination(s) updated successfully.`,
      ...failed.map((f) => `• <#${f.channelId}> — ${f.reason}`),
    ];
    return message.reply({ embeds: [new EmbedBuilder().setColor(failed.length ? "Red" : client.color).setDescription(lines.join("\n"))] });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("sendnoprefix")
    .setDescription("Post the No Prefix reward panel"),

  slashRun: async (client, interaction) => {
    const owners = client.config.ownerIDS || ["761459615408979989"];
    if (!owners.includes(interaction.user.id)) {
      return interaction.reply({ content: "� You are not authorized to use this command.", flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const results = await distributePanel(client, buildNoprefixPanel(client));
    const ok = results.filter((r) => r.ok);
    const failed = results.filter((r) => !r.ok);
    if (!results.length) {
      return interaction.editReply("No destination available. Register one with `.noprefixsend add <channelId>`.");
    }
    const lines = [
      `${ok.length} destination(s) updated successfully.`,
      ...failed.map((f) => `• <#${f.channelId}> — ${f.reason}`),
    ];
    return interaction.editReply(lines.join("\n").slice(0, 1900));
  },
};
