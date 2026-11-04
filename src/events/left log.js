const { EmbedBuilder } = require("discord.js");
const client = require("..");
const { sendEmbeds } = require("../utils/logWebhooks.js");

// Default fake users
client.fakeUsers = client.fakeUsers || 0;

module.exports = async (client) => {
  client.on("guildDelete", async (guild) => {
    try {
      // Real Users
      const realUsers = client.guilds.cache.reduce(
        (acc, g) => acc + (g.memberCount || 0),
        0
      );

      // Combined Total
      const totalUsers = realUsers + client.fakeUsers;

      // Total Servers
      const totalGuilds = client.guilds.cache.size;

      // ========== Custom Banner (Baaz ™ — from .env via config) ==========
        const bannerURL = client.config.bannerImage;

      // ========== Embed ==========
      const em = new EmbedBuilder()
        .setTitle(`Guild Left`)
        .setColor(client.color)
        .setAuthor({
          name: `${client.user.username}`,
          iconURL: client.user.displayAvatarURL(),
        })
        .setThumbnail(guild.iconURL({ dynamic: true })) // server icon
        .setImage(bannerURL) // custom banner added
        .addFields([
          {
            name: `Guild Info`,
            value: `Guild Name: ${guild.name}\nGuild Id: ${
              guild.id
            }\nGuild Created: <t:${Math.round(
              guild.createdTimestamp / 1000
            )}:R>\nMemberCount: ${guild.memberCount} Members`,
          },
          {
            name: `Bot Info`,
            value: `**Servers:** ${totalGuilds}\n**Users:** ${totalUsers.toLocaleString()}`,
          },
        ])
        .setTimestamp();

      // Multi-webhook delivery: legacy .env leave-log ∪ owner-registered .leavel URLs
      const delivered = await sendEmbeds(client, "leave-log", [em]);
      if (!delivered.sent && !delivered.attempted) {
        console.log("No leave-log webhook configured (.env or .leavel) — skipping delivery.");
      }
    } catch (error) {
      console.log("Error sending guild left webhook:", error);
    }
  });
};
