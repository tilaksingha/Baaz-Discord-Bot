const { KazagumoPlayer } = require("kazagumo");

module.exports = {
  name: "playerCreate",

  run: async (client, player) => {
    const name = client.guilds.cache.get(player.guildId)?.name || `Guild ${player.guildId}`;
    client.logger.log(`Player Create in ${name} [ ${player.guildId} ]`, "log");

    const guildPrefix = client.db.prefixes.get(player.guildId);
    const prefix = guildPrefix?.prefix || client.prefix;

    client.rest
      .put(`/channels/${player.voiceId}/voice-status`, {
        body: { status: `<:emoji_13:1546149656143331388> Use **${prefix}Play** To Enjoy Your Fav Songs` },
      })
      .catch(() => null);

    const guild = client.guilds.cache.get(player.guildId);
    if (!guild) return;

    if (client.voiceHealthMonitor) {
      client.voiceHealthMonitor.startMonitoring(player);
    }
  },
};
