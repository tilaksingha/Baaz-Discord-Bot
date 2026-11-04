const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder
} = require("discord.js");
const setup = require("../models/SetupSchema.js");
const { getGuildAppearance, resolveGuildAppearance } = require("../utils/guildAppearance.js");

const updateMessage = async (player, client, track) => {
  const updateData = await setup.findOne({ guildId: player.guildId });
  if (updateData) {
    try {
      const channel = await client.channels.fetch(updateData.channelId);
      const message = await channel.messages.fetch(updateData.messageId);
      // Per-server appearance (live member data first, audit copy + global fallback)
      const appearance = resolveGuildAppearance(client, await getGuildAppearance(player.guildId), message.guild?.members.me);
      const title = track
        ? `>>> ${client.emoji.playing} **Now Playing**: **[${
            track.title.length > 50
              ? track.title.slice(0, 50) + "..."
              : track.title || "Unknown Track"
          }](${client.config.ssLink})**\n${client.emoji.requester} **Requestor**: ${
            track.requester || `**${client.config.botName || "Baaz ™"}**`
          } `
        : "__**Join a Voice Channel & Request a Song**__\n**Elevate Your Music Experience with Baaz ™**: Join Vc & Request a Song. We are here to Deliver The High Quality Music For You!";

      let embedl = new EmbedBuilder()
        .setColor(client.color)
          .setImage(appearance.banner)

      let embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(title)
        .setImage(`${client.config.setupBgLink}`)
        .setAuthor({
          name: `${appearance.name} - Requests`,
          iconURL: message.guild.iconURL({ dynamic: true }),
        })
        .setFooter({
          text: `| Thanks for choosing ${appearance.name}`,
            iconURL: appearance.avatar,
        });

      const filterRow = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("filterSelect")
          .setPlaceholder("Select a filter")
          .addOptions(
            // Values match FILTERS keys in src/utils/filterEngine.js (single-mode).
            {
              label: "Bass Boost",
              description: "Apply a bass boost filter",
              value: "bassboost",
              emoji: "<:filter:1433864705402863878>",
            },
            {
              label: "Nightcore",
              description: "Apply a nightcore filter",
              value: "nightcore",
              emoji: "<:filter:1433864705402863878>",
            },
            {
              label: "3D",
              description: "Apply a 3D spatial filter",
              value: "3d",
              emoji: "<:filter:1433864705402863878>",
            },
            {
              label: "Slowed",
              description: "Apply a slowed + reverb filter",
              value: "slowed",
              emoji: "<:filter:1433864705402863878>",
            },
            {
              label: "Lo-Fi",
              description: "Apply a cozy lo-fi filter",
              value: "lofi",
              emoji: "<:filter:1433864705402863878>",
            },
            {
              label: "Chipmunk",
              description: "Apply a chipmunk filter",
              value: "chipmunk",
              emoji: "<:filter:1433864705402863878>",
            },
            {
              label: "Daycore",
              description: "Apply a daycore filter",
              value: "daycore",
              emoji: "<:filter:1433864705402863878>",
            },
            {
              label: "Deep Space",
              description: "Apply a deep space filter",
              value: "deepspace",
              emoji: "<:filter:1433864705402863878>",
            },
            {
              label: "None",
              description: "Remove all filters",
              value: "none",
              emoji: "<:filter:1433864705402863878>",
            }
          )
      );

      const row = new ActionRowBuilder()
        .addComponents(
        new ButtonBuilder()
          .setCustomId("setup_vol+")
          .setLabel("Vol+")
          .setStyle(ButtonStyle.Success)
        )
        .addComponents(
        new ButtonBuilder()
          .setCustomId("setup_pause")
          .setLabel(player.paused ? "Resume" : "Pause")
          .setStyle(ButtonStyle.Primary)
        )
        .addComponents(
         new ButtonBuilder()
           .setCustomId("setup_skip")
           .setLabel("Skip")
           .setStyle(ButtonStyle.Secondary)
        )
        .addComponents(
        new ButtonBuilder()
          .setCustomId("setup_vol-")
          .setLabel("Vol-")
          .setStyle(ButtonStyle.Danger)
        );

      const row2 = new ActionRowBuilder()
        .addComponents(
        new ButtonBuilder()
          .setCustomId("setup_shuffle")
          .setLabel("Shuffle")
          .setStyle(ButtonStyle.Success)
        )
        .addComponents(
        new ButtonBuilder()
          .setCustomId("setup_replay")
          .setLabel("Replay")
          .setStyle(ButtonStyle.Primary)
        )
        .addComponents(
        new ButtonBuilder()
          .setCustomId("setup_clear")
          .setLabel("Clear")
          .setStyle(ButtonStyle.Secondary)
        )
        .addComponents(
        new ButtonBuilder()
          .setCustomId("setup_stop")
          .setLabel("X")
          .setStyle(ButtonStyle.Danger)
        )
      await message.edit({
        embeds: [embedl, embed],
        components: [filterRow, row, row2],
      });
    } catch (error) {
      console.error("Error editing message:", error);
    }
  }
};

module.exports = updateMessage;
