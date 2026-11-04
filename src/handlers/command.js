const { readdirSync } = require("fs");
const { WebhookClient, EmbedBuilder } = require("discord.js");
const con = require("../console/designerConsole");

module.exports = async (client) => {
  // Create webhook client (Baaz ™ startup log — URL comes from .env via config)
  const webhookUrl = client.config.startupWebhook;
  const webhook = webhookUrl ? new WebhookClient({ url: webhookUrl }) : null;

  try {
    // Load commands dynamically
    const notReady = [];
    readdirSync("./src/commands/").forEach((dir) => {
      const commands = readdirSync(`./src/commands/${dir}`).filter((f) =>
        f.endsWith(".js")
      );

      for (const cmd of commands) {
        const command = require(`../commands/${dir}/${cmd}`);
        if (command.name) {
          client.mcommands.set(command.name, command);
        } else {
          notReady.push(`${dir}/${cmd}`);
        }
      }
    });
    if (notReady.length) {
      con.warn("CMDS", `${client.mcommands.size} prefix commands loaded (skipped ${notReady.length}: ${notReady.join(", ")})`);
    }

    con.ok("CMDS", `${client.mcommands.size} prefix command(s) ready (slash follows via slash manager)`);
    con.phase(2, 5, "COMMANDS", `${client.mcommands.size} prefix loaded`);
  } catch (error) {
    con.error("CMDS", `load failed — ${con.shortError(error)}`);
  }

  // Create embed for startup message (manual description)
  const embed = new EmbedBuilder()
    .setColor(client.color)
    .setTitle("Baaz ™ Startup Initiated")
    .setDescription(
      "> Commands Loaded\n" +
      "> Riffy Initialized\n" +
      "> Database Connected\n" +
      "> Baaz ™ Ready\n" +
      "> Event Listeners Registered\n" +
      "> Webhook Connected"
    )
      .setThumbnail(client.config.thumbnailImage)
      .setImage(client.config.bannerImage)
    .setFooter({ text: client.config.brandFooter || "Baaz ™ is Love", iconURL: client.user?.displayAvatarURL() })
    .setTimestamp();

  // Send the embed to the webhook
  if (webhook) webhook.send({ embeds: [embed] }).catch(() => {});
};
