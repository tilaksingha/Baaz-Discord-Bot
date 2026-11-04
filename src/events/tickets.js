// Phase 6 — Tickets janitor. Keeps ticket docs in sync with Discord:
// deleted ticket channel → drop its doc; deleted category/log/panel
// channel → unpin it from config instead of pointing at a ghost.

const TicketConfig = require("../models/TicketConfig.js");
const TicketCategory = require("../models/TicketCategory.js");
const Ticket = require("../models/Ticket.js");

module.exports = async (client) => {
  client.on("channelDelete", async (channel) => {
    try {
      if (!channel?.guild) return;
      const guildId = channel.guild.id;
      // Ticket channel gone → drop the record (frees the user's slot).
      if (await Ticket.findOne({ channelId: channel.id }).catch(() => null)) {
        await Ticket.deleteOne({ channelId: channel.id }).catch(() => {});
        return;
      }
      // Category / log / panel channel gone → unpin from config.
      const cfg = await TicketConfig.findOne({ guildId }).catch(() => null);
      if (!cfg) return;
      let dirty = false;
      if (cfg.logChannelId === channel.id) { cfg.logChannelId = null; dirty = true; }
      if (cfg.closedCategoryId === channel.id) { cfg.closedCategoryId = null; dirty = true; }
      if (cfg.panelChannelId === channel.id) { cfg.panelChannelId = null; cfg.panelMessageId = null; dirty = true; }
      if (dirty) await cfg.save().catch(() => {});
      const cat = await TicketCategory.findOne({ guildId, discordCategoryId: channel.id }).catch(() => null);
      if (cat) {
        // Keep the category (tickets may reference it) but mark it for repair.
        cat.discordCategoryId = null;
        await cat.save().catch(() => {});
      }
    } catch {}
  });

  client.on("guildDelete", async (guild) => {
    try {
      if (!guild?.id) return;
      await TicketConfig.deleteOne({ guildId: guild.id }).catch(() => {});
      await TicketCategory.deleteMany({ guildId: guild.id }).catch(() => {});
      await Ticket.deleteMany({ guildId: guild.id }).catch(() => {});
    } catch {}
  });
};
