// Baaz ™ snipe recorder — caches recent deletes for the `snipe` command.
// Separate listener (like memberjoin.js): never touches command flow.

const { recordSnipe, clearSnipe } = require("../utils/moderation.js");

module.exports = async (client) => {
  client.on("messageDelete", async (message) => {
    recordSnipe(message);
  });

  client.on("messageDeleteBulk", async (messages) => {
    try {
      const first = messages.first();
      if (first?.guild) clearSnipe(first.guild.id, first.channel.id);
    } catch {}
  });
};
