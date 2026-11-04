const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  WebhookClient
} = require("discord.js");
const noPrefix = require("../../models/NoPrefixSchema.js");

// Owner IDs (Baaz ™ — from .env via config, fallback kept for test phase)
const getOwnerIDs = (client) => client?.config?.ownerIDS || ['761459615408979989'];

// Webhook for logs (Baaz ™ — from .env, fallback kept for test phase)
require("dotenv").config();
const getLogWebhook = () => new WebhookClient({
    url: process.env.NOPREFIX_LOG || "https://discord.com/api/webhooks/1499378448219635732/MvXGpGqMgG2f3hQ08E5GZuS8ukLLYp6BGnPks9xh7EcXTP8rso7VuU7Qt2xLnSaGx7mI"
});

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (owner cleanup, keep for later restore) — prefix run kept
  name: "noprefix",
  aliases: ["prime", 'np'],
  description: "Add or remove users from the NoPrefix list",
  category: "Owner",
  ownerOnly: true,

  run: async (client, message, args, prefix) => {
    // === Owner check ===
    if (!getOwnerIDs(client).includes(message.author.id)) return;

    try {
      let userId;
      if (message.mentions.users.size) {
        userId = message.mentions.users.first().id;
      } else if (args[1] && !isNaN(args[1])) {
        userId = args[1];
      }

      if (!args[0]) {
        const embed = new EmbedBuilder()
          .setColor(client.color)
          .setAuthor({ name: "NoPrefix Manager", iconURL: client.user.displayAvatarURL() })
          .setDescription(`⚙� Usage: \`${prefix}noprefix add/remove/list [user] [duration]\``);
        return message.channel.send({ embeds: [embed] });
      }

      // === ADD USER ===
      if (args[0].toLowerCase() === "add") {
        if (!userId) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor("Red").setDescription("<:icons_cross:1466118143301652584> Please mention a user or provide a valid ID to add.")]
          });
        }

        let duration = null;
        if (args[2]) {
          const timeMatch = args[2].match(/^(\d+)(s|m|h|d|w|y)$/);
          if (timeMatch) {
            const value = parseInt(timeMatch[1]);
            const unit = timeMatch[2];
            const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000, y: 31557600000 };
            duration = value * multipliers[unit];
          }
        }

        const existingData = await noPrefix.findOne({ userId });
        if (existingData) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription("⚠� This user already has NoPrefix enabled.")]
          });
        }

        const expireAt = duration ? Date.now() + duration : null;
        await noPrefix.create({ userId, expireAt });

        const successEmbed = new EmbedBuilder()
          .setColor("Green")
          .setAuthor({ name: "NoPrefix Added" })
          .setDescription(`> 👤 <@${userId}> has been granted **NoPrefix access**\n**Duration:** \`${duration ? formatDuration(duration) : "Unlimited"}\``);

        await message.channel.send({ embeds: [successEmbed] });
        await sendLog("Added", message.author, userId, duration);
      }

      // === REMOVE USER ===
      if (args[0].toLowerCase() === "remove") {
        if (!userId) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor("Red").setDescription("<:icons_cross:1466118143301652584> Please mention a user or provide a valid ID to remove.")]
          });
        }

        const data = await noPrefix.findOne({ userId });
        if (!data) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription("<:icons_cross:1466118143301652584> This user does not have NoPrefix.")]
          });
        }

        await noPrefix.findOneAndDelete({ userId });

        const removedEmbed = new EmbedBuilder()
          .setColor("Red")
          .setAuthor({ name: "NoPrefix Removed" })
          .setDescription(`> 👤 <@${userId}> has been **removed** from the NoPrefix list.`);

        await message.channel.send({ embeds: [removedEmbed] });
        await sendLog("Removed", message.author, userId);
      }

      // === LIST USERS ===
      if (["list", "show"].includes(args[0].toLowerCase())) {
        const data = await noPrefix.find();
        if (!data.length) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription("<:icons_cross:1466118143301652584> No users currently have NoPrefix.")]
          });
        }

        let users = [];
        for (let i = 0; i < data.length; i++) {
          try {
            const user = await client.users.fetch(data[i].userId);
            let expiryText;

            if (data[i].expireAt) {
              let remainingTime = data[i].expireAt - Date.now();
              if (remainingTime > 0) {
                expiryText = `� Expires in \`${formatDuration(remainingTime)}\``;
              } else {
                await noPrefix.findOneAndDelete({ userId: data[i].userId });
                continue;
              }
            } else {
              expiryText = "Unlimited";
            }

            users.push(`**${i + 1}.** [${user.globalName || user.username}](https://discord.com/users/${user.id}) — ${expiryText}`);
          } catch {
            continue;
          }
        }

        if (!users.length) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription("ℹ� No active NoPrefix users found.")]
          });
        }

        const chunkSize = 10;
        let pages = [];
        for (let i = 0; i < users.length; i += chunkSize) {
          const chunk = users.slice(i, i + chunkSize);
          const embed = new EmbedBuilder()
            .setColor(client.color)
            .setTitle("📋 NoPrefix List")
            .setDescription(chunk.join("\n"))
            .setFooter({ text: `Page ${pages.length + 1}/${Math.ceil(users.length / chunkSize)}` });

          pages.push(embed);
        }

        let page = 0;
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("prev").setLabel("⬅�").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("next").setLabel("➡�").setStyle(ButtonStyle.Primary)
        );

        const msg = await message.channel.send({ embeds: [pages[page]], components: pages.length > 1 ? [row] : [] });

        if (pages.length > 1) {
          const collector = msg.createMessageComponentCollector({ time: 60000 });

          collector.on("collect", async (i) => {
            if (i.user.id !== message.author.id) {
              return i.reply({ content: "You cannot use these buttons.", flags: MessageFlags.Ephemeral });
            }

            if (i.customId === "prev") {
              page = page > 0 ? page - 1 : pages.length - 1;
            } else if (i.customId === "next") {
              page = page + 1 < pages.length ? page + 1 : 0;
            }

            await i.update({ embeds: [pages[page]], components: [row] });
          });

          collector.on("end", () => {
            msg.edit({ components: [] }).catch(() => {});
          });
        }
      }

    } catch (error) {
      console.log(error);
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("noprefix")
    .setDescription("Add or remove users from the NoPrefix list")
    .addSubcommand((s) => s.setName("add").setDescription("Grant NoPrefix access to a user")
      .addUserOption((o) => o.setName("user").setDescription("User to grant access to").setRequired(true))
      .addStringOption((o) => o.setName("duration").setDescription("Duration e.g. 7d, 12h, 30m (omit = unlimited)").setRequired(false)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove NoPrefix access from a user")
      .addUserOption((o) => o.setName("user").setDescription("User to remove").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List NoPrefix users")),

  slashRun: async (client, interaction) => {
    if (!getOwnerIDs(client).includes(interaction.user.id)) {
      return interaction.reply({ content: "� You are not authorized to use this command.", flags: MessageFlags.Ephemeral });
    }
    try {
      await interaction.deferReply();
      const sub = interaction.options.getSubcommand();

      const parseDuration = (str) => {
        if (!str) return null;
        const timeMatch = str.match(/^(\d+)(s|m|h|d|w|y)$/);
        if (!timeMatch) return null;
        const value = parseInt(timeMatch[1]);
        const unit = timeMatch[2];
        const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000, y: 31557600000 };
        return value * multipliers[unit];
      };

      if (sub === "add") {
        const target = interaction.options.getUser("user");
        const userId = target?.id;
        if (!userId) {
          return interaction.editReply({ embeds: [new EmbedBuilder().setColor("Red").setDescription("<:icons_cross:1466118143301652584> Please mention a user to add.")] });
        }
        const durationStr = interaction.options.getString("duration");
        let duration = parseDuration(durationStr);
        if (durationStr && !duration) {
          return interaction.editReply({ embeds: [new EmbedBuilder().setColor("Red").setDescription("<:icons_cross:1466118143301652584> Invalid duration. Use e.g. `7d`, `12h`, `30m`.")] });
        }
        const existingData = await noPrefix.findOne({ userId });
        if (existingData) {
          return interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription("⚠� This user already has NoPrefix enabled.")] });
        }
        const expireAt = duration ? Date.now() + duration : null;
        await noPrefix.create({ userId, expireAt });
        const successEmbed = new EmbedBuilder()
          .setColor("Green")
          .setAuthor({ name: "NoPrefix Added" })
          .setDescription(`> 👤 <@${userId}> has been granted **NoPrefix access**\n**Duration:** \`${duration ? formatDuration(duration) : "Unlimited"}\``);
        await interaction.editReply({ embeds: [successEmbed] });
        await sendLog("Added", interaction.user, userId, duration);
        return;
      }

      if (sub === "remove") {
        const target = interaction.options.getUser("user");
        const userId = target?.id;
        if (!userId) {
          return interaction.editReply({ embeds: [new EmbedBuilder().setColor("Red").setDescription("<:icons_cross:1466118143301652584> Please mention a user to remove.")] });
        }
        const data = await noPrefix.findOne({ userId });
        if (!data) {
          return interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription("<:icons_cross:1466118143301652584> This user does not have NoPrefix.")] });
        }
        await noPrefix.findOneAndDelete({ userId });
        const removedEmbed = new EmbedBuilder()
          .setColor("Red")
          .setAuthor({ name: "NoPrefix Removed" })
          .setDescription(`> 👤 <@${userId}> has been **removed** from the NoPrefix list.`);
        await interaction.editReply({ embeds: [removedEmbed] });
        await sendLog("Removed", interaction.user, userId);
        return;
      }

      if (sub === "list") {
        const data = await noPrefix.find();
        if (!data.length) {
          return interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription("<:icons_cross:1466118143301652584> No users currently have NoPrefix.")] });
        }
        let users = [];
        for (let i = 0; i < data.length; i++) {
          try {
            const user = await client.users.fetch(data[i].userId);
            let expiryText;
            if (data[i].expireAt) {
              let remainingTime = data[i].expireAt - Date.now();
              if (remainingTime > 0) {
                expiryText = `� Expires in \`${formatDuration(remainingTime)}\``;
              } else {
                await noPrefix.findOneAndDelete({ userId: data[i].userId });
                continue;
              }
            } else {
              expiryText = "Unlimited";
            }
            users.push(`**${users.length + 1}.** [${user.globalName || user.username}](https://discord.com/users/${user.id}) — ${expiryText}`);
          } catch {
            continue;
          }
        }
        if (!users.length) {
          return interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription("ℹ� No active NoPrefix users found.")] });
        }
        const chunkSize = 10;
        let pages = [];
        for (let i = 0; i < users.length; i += chunkSize) {
          const chunk = users.slice(i, i + chunkSize);
          const embed = new EmbedBuilder()
            .setColor(client.color)
            .setTitle("📋 NoPrefix List")
            .setDescription(chunk.join("\n"))
            .setFooter({ text: `Page ${pages.length + 1}/${Math.ceil(users.length / chunkSize)}` });
          pages.push(embed);
        }
        let page = 0;
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("prev").setLabel("⬅�").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("next").setLabel("➡�").setStyle(ButtonStyle.Primary)
        );
        const msg = await interaction.editReply({ embeds: [pages[page]], components: pages.length > 1 ? [row] : [] }).then(() => interaction.fetchReply());
        if (pages.length > 1) {
          const collector = msg.createMessageComponentCollector({ time: 60000 });
          collector.on("collect", async (btn) => {
            if (btn.user.id !== interaction.user.id) {
              return btn.reply({ content: "You cannot use these buttons.", flags: MessageFlags.Ephemeral });
            }
            if (btn.customId === "prev") page = page > 0 ? page - 1 : pages.length - 1;
            else if (btn.customId === "next") page = page + 1 < pages.length ? page + 1 : 0;
            await btn.update({ embeds: [pages[page]], components: [row] });
          });
          collector.on("end", () => { interaction.editReply({ components: [] }).catch(() => {}); });
        }
      }
    } catch (error) {
      console.log(error);
      if (interaction.deferred || interaction.replied) await interaction.editReply({ content: "An error occurred." }).catch(() => {});
      else await interaction.reply({ content: "An error occurred.", flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
};

function formatDuration(ms) {
  const seconds = Math.floor(ms / 1000) % 60;
  const minutes = Math.floor(ms / 60000) % 60;
  const hours = Math.floor(ms / 3600000) % 24;
  const days = Math.floor(ms / 86400000) % 7;
  const weeks = Math.floor(ms / 604800000) % 52;
  const years = Math.floor(ms / 31557600000);

  let parts = [];
  if (years) parts.push(`${years}y`);
  if (weeks) parts.push(`${weeks}w`);
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds) parts.push(`${seconds}s`);

  return parts.length ? parts.join(", ") : "0s";
}

// === Logging Function ===
async function sendLog(action, executor, targetId, duration = null) {
  const logEmbed = new EmbedBuilder()
    .setColor(action.includes("Added") ? "Green" : "Red")
    .setTitle(`NoPrefix ${action}`)
    .addFields(
      { name: "> Target User", value: `<@${targetId}> (\`${targetId}\`)`, inline: false },
      { name: "> Moderator", value: `${executor.tag} (\`${executor.id}\`)`, inline: false },
      { name: "> Duration", value: duration ? formatDuration(duration) : "Unlimited", inline: false }
    )
    .setTimestamp();

  return getLogWebhook().send({ embeds: [logEmbed] }).catch(() => {});
}
