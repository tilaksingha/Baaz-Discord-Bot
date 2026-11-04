const {
  EmbedBuilder,
  SlashCommandBuilder,
  InteractionContextType,
  ApplicationIntegrationType,
} = require("discord.js");
const Afk = require("../../models/AfkSchema.js");
const { executeWithInteraction } = require("../../utils/interactionHelper.js");

// Prefix + slash support.
// Usage (prefix):
//   afk              → show your current AFK status
//   afk <reason...>  → go AFK (updates if already AFK)
//   afk clear        → clear your AFK manually
// Usage (slash):
//   /afk [reason]    → show status or go AFK
// Auto-clears on your next message; mentions of AFK users get a notice.

// Shared handler for both prefix and slash
async function handleAfk(client, guild, user, reason) {
  const tick = "<:check:1466333427304497153>";
  
  // reason === null: show current status
  // reason === "__clear": clear AFK
  // reason is a string: set AFK
  
  if (reason === null) {
    const cur = await Afk.findOne({
      guildId: guild?.id,
      userId: user.id,
      reason: { $exists: true, $ne: null },
    }).lean().catch(() => null);
    if (!cur) {
      return {
        embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`You are not AFK. Use \`afk <reason>\` or \`/afk reason:\` to set one.`)],
      };
    }
    return {
      embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`You are AFK: **${cur.reason}**\nAuto-reply will mention you when someone pings you.`)],
    };
  }
  
  if (reason === "__clear") {
    const result = await Afk.findOneAndUpdate(
      { guildId: guild?.id, userId: user.id, reason: { $exists: true, $ne: null } },
      { $unset: { reason: "", at: "", mentions: "" } }
    ).catch(() => null);
    return {
      embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(result ? `${tick} | Welcome back — AFK cleared.` : "You weren't AFK.")],
    };
  }
  
  if (/(discord\.gg|gg\/|discord\.com\/invite)/i.test(reason)) {
    return {
      embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription("No server invites in AFK reasons.")],
    };
  }
  
  await Afk.findOneAndUpdate(
    { guildId: guild?.id, userId: user.id },
    { $set: { reason, at: new Date(), mentions: 0 } },
    { upsert: true }
  ).catch(() => {});
  return {
    embeds: [new EmbedBuilder().setColor(client.color)
      .setDescription(`${tick} | You're now AFK: **${reason}**\nI'll auto-reply when someone mentions you.`)],
  };
}

module.exports = {
  name: "afk",
  aliases: [],
  description: "Set an AFK status with auto-reply on mention.",
  category: "Automations",
  cooldown: 5,

  // ---------- slash path (guild + user install, guild + DM contexts) ----------
  data: new SlashCommandBuilder()
    .setName("afk")
    .setDescription("Set an AFK status — auto-replies when you're mentioned")
    .setContexts(
      InteractionContextType.Guild,
      InteractionContextType.BotDM,
      InteractionContextType.PrivateChannel
    )
    .setIntegrationTypes(
      ApplicationIntegrationType.GuildInstall,
      ApplicationIntegrationType.UserInstall
    )
    .addStringOption((o) => o.setName("reason").setDescription("AFK reason (optional)").setMaxLength(200)),

  slashRun: async (client, interaction) => {
    const reason = interaction.options.getString("reason") || null;
    return executeWithInteraction(interaction, async () => {
      return await handleAfk(client, interaction.guild, interaction.user, reason);
    }, { defer: true });
  },

  // ---------- prefix path ----------
  run: async (client, message, args) => {
    const sub = (args[0] || "").toLowerCase();
    
    // /afk with no reason: show current status
    if (!sub) {
      return message.reply(await handleAfk(client, message.guild, message.author, null));
    }
    
    // afk clear: remove AFK
    if (sub === "clear" || sub === "remove" || sub === "off") {
      return message.reply(await handleAfk(client, message.guild, message.author, "__clear"));
    }
    
    // afk <reason>: go AFK
    const reason = args.join(" ").slice(0, 200) || "AFK";
    return message.reply(await handleAfk(client, message.guild, message.author, reason));
  },
};
