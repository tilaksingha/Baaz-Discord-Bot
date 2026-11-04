const { prefix } = require("../../config.js");
const { ActivityType, REST, Routes } = require("discord.js");

module.exports = {
  name: "clientReady",
  run: async (client) => {
    client.logger.log(`${client.user.username} is now online.`, "ready");

    const giveawayManager = require("../../utils/giveawayManager");
    giveawayManager.init(client);

    const { ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, MessageFlags } = require("discord.js");
    const rebootData = client.db.reboot.getAll()[0];
    if (rebootData) {
      client.db.reboot.delete(rebootData.id);
      const channel = client.channels.cache.get(rebootData.channelId);
      if (channel) {
        try {
          const msg = await channel.messages.fetch(rebootData.messageId);
          if (msg) {
            const restartedContainer = new ContainerBuilder()
              .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${client.emoji.check} Bot Has Been Successfully Restarted.**`))

            await msg.edit({
              components: [restartedContainer],
              flags: MessageFlags.IsComponentsV2
            });
          }
        } catch (e) { }
      }
    }

    client.logger.log(
      `Ready on ${client.guilds.cache.size} servers, for a total of ${client.users.cache.size} users`,
      "ready",
    );

    for (const guild of client.guilds.cache.values()) {
      giveawayManager.syncGiveaways(client, guild).catch(() => { });
    }

    client.guildInvites = client.guildInvites || new Map();
    (async () => {
      for (const guild of client.guilds.cache.values()) {
        try {
          if (guild.vanityURLCode) {
            client.guildInvites.set(guild.id, `https://discord.gg/${guild.vanityURLCode}`);
            continue;
          }
          const existingInvites = await guild.invites?.fetch().catch(() => null);
          if (existingInvites && existingInvites.size > 0) {
            const inv = existingInvites.find(i => !i.expiresAt) || existingInvites.first();
            if (inv?.url) {
              client.guildInvites.set(guild.id, inv.url);
            }
          }
        } catch { }
      }
    })().catch(() => { });

    // Deploy or refresh persistent No-Prefix claim embed in configured channel
    const sendNoPrefixEmbed = require("../../utils/sendNoPrefixEmbed");
    sendNoPrefixEmbed(client).catch((err) => {
      console.error("[NoPrefix Claim] Failed to deploy claim embed on ready:", err.message);
    });

    // Clear all slash commands from Discord
    try {
      const rest = new REST({ version: "10" }).setToken(client.token);
      client.logger.log("Clearing all slash commands from Discord...", "cmd");
      await rest.put(Routes.applicationCommands(client.user.id), { body: [] });
      client.logger.log("Successfully cleared all slash commands from Discord.", "cmd");
    } catch (error) {
      console.error("Error clearing slash commands:", error);
    }

    setInterval(() => {
      const totalMembers = client.guilds.cache.reduce((acc, guild) => acc + guild.memberCount, 0);
      const statuses = [
        `Serving ${client.guilds.cache.size} Guilds | ${client.users.cache.size} Users`,
        `Use ${prefix}Help To Get Started`,
        `Pure Musical Bliss!`,
        `High Quality | 24/7 Music`
      ];

      const status = statuses[Math.floor(Math.random() * statuses.length)];

      client.user.setPresence({
        activities: [
          {
            name: status,
            type: ActivityType.Custom,
          },
        ],
        status: "idle",
      });
    }, 7000);
  },
};
