// Baaz ™ automod listener — delegates to the shared automod core.
// Separate listener (like memberjoin.js): never touches command flow.

const { handleMessage } = require("../utils/automod.js");

module.exports = async (client) => {
  client.on("messageCreate", async (message) => {
    await handleMessage(client, message).catch(() => {});
  });
};
