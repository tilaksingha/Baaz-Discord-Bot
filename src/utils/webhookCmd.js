// Baaz ™ — shared factory for the four PUBLIC owner log-webhook commands
// (.shardl / .errorl / .joinl / .leavel). Each command manages one category.
// Owner-only; never exposes tokens (listing is always redacted).

const { EmbedBuilder } = require("discord.js");
const { categoryKeys, isValidWebhook, addWebhook, removeWebhook, listWebhooks, CATEGORY_LABEL } = require("./logWebhooks.js");

const TICK = "<:check:1466333427304497153>";
const CROSS = "<:icons_cross:1466118143301652584>";

function makeWebhookCommand(name, category) {
  const label = `${CATEGORY_LABEL[category]} webhook`;
  return {
    name,
    category: "owner",
    description: `Add/remove/list ${label} destinations (owner).`,
    ownerOnly: true,
    hidden: true,

    run: async (client, message, args) => {
      const owners = client.config.ownerIDS || [];
      if (!owners.includes(message.author.id)) {
        return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | Owner-only command.`)] });
      }
      const tick = null; // fall back gracefully if emoji missing
      const ok = TICK, cross = CROSS;
      const sub = (args[0] || "list").toLowerCase();

      if (sub === "list") {
        const info = await listWebhooks(client, category);
        const fields = [
          { name: "Built-in (.env)", value: info.legacy || "_none_" },
          { name: "Registered (this command)", value: info.added.length ? info.added.map((u, i) => `\`${i + 1}.\` ${u}`).join("\n") : "_none_" },
          { name: "Total destinations", value: `\`${info.total}\`` },
        ];
        return message.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setTitle(`${label} Destinations`).addFields(fields)],
        });
      }

      if (sub !== "add" && sub !== "remove") {
        return message.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(
            `${cross} | Usage: \`${message.content.split(" ")[0]} <add|remove|list> [webhook URL]\``
          )],
        });
      }

      const url = (args[1] || "").trim();
      if (!url) {
        return message.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Provide a webhook URL.`)],
        });
      }
      if (!isValidWebhook(url)) {
        return message.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(
            `${cross} | Not a valid Discord webhook URL.\nExpected: \`https://discord.com/api/webhooks/<id>/<token>\``
          )],
        });
      }

      if (sub === "add") {
        const res = await addWebhook(client, category, url);
        if (res.ok) {
          return message.reply({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(
              `${ok} | ${label} registered. It will receive ${category} events alongside the built-in one.`
            )],
          });
        }
        const note = res.reason === "exists" ? "That webhook is already registered." : "Couldn't save it — please try again.";
        return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${note}`)] });
      }

      // sub === "remove"
      const res = await removeWebhook(client, category, url);
      if (res.ok) {
        return message.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${ok} | ${label} removed.`)],
        });
      }
      const note = res.reason === "not-found" ? "That webhook isn't registered." : "Couldn't remove it — please try again.";
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${note}`)] });
    },
  };
}

module.exports = { makeWebhookCommand };
