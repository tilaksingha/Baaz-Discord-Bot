module.exports = {
  name: "playerDestroy",
  run: async (client, player) => {
    try {
      player.destroyed = true;

      const guild = client.guilds.cache.get(player.guildId);
      if (!guild) return;

      const name = guild.name;

      if (player.voiceId) {
        try {
          await client.rest.put(`/channels/${player.voiceId}/voice-status`, { body: { status: `` } });
        } catch (err) {
        }
      }

      client.logger.log(`Player Destroy in ${name ? name : 'Unknown'} [ ${player.guildId} ]`, "log");

      if (player.data.get("message") && player.data.get("message").deletable) {
        await player.data.get("message").delete().catch(() => null);
      }

      if (player.queue && player.queue.previous) {
        player.queue.previous = [];
      }

      if (client.voiceHealthMonitor) {
        client.voiceHealthMonitor.stopMonitoring(player.guildId);
      }

      player.data.clear();
    } catch (err) {
      client.logger.log(`Error in player destroy: ${err.message}`, "error");
    }
  },
};
