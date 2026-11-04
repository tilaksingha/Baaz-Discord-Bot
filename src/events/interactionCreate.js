const { handleChatInput } = require("../handlers/slashManager");
const handleButton = require("../handlers/buttonHandler");
const handleSetupControls = require("../handlers/setupControls");
const handleTicketVerify = require("../handlers/ticketVerifyHandler");

module.exports = async (client) => {
  client.on("interactionCreate", async (interaction) => {
    try {
      // Slash commands → global slash manager.
      if (interaction.isChatInputCommand()) {
        return handleChatInput(client, interaction);
      }
      // Setup-panel controls (persistent music panel) → setup handler.
      // Other buttons/selects are handled by message collectors — ignore them here.
      if (interaction.isButton() || interaction.isStringSelectMenu?.()) {
        if (await handleSetupControls(client, interaction)) return;
      }
      // Tickets + verification (persistent panels/actions/modal — survive restarts).
      if (interaction.isButton?.() || interaction.isStringSelectMenu?.() || interaction.isModalSubmit?.()) {
        if (await handleTicketVerify(client, interaction)) return;
      }
      // Trial panel buttons (persistent — survive restarts) → trial handler.
      if (interaction.isButton()) {
        return handleButton(client, interaction);
      }
    } catch (err) {
      console.error("[INTERACTION]", err);
    }
  });
};
