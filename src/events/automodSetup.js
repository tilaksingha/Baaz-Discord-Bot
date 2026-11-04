// Baaz ™ automod — new-guild setup prompt.
// Deliberately creates NO native rule and writes NO automod config on join; it
// only tells the guild owner how to set AutoMod up, so moderation behavior never
// changes silently. `automod enable` provisions the native defaults (Spam /
// Mention Spam / Profanity) and switches the custom guards on; `automod native
// off` removes the BAAZ-owned native rules for good.
// Separate listener (like Join logs.js / memberjoin.js): never touches command flow.

const { EmbedBuilder } = require("discord.js");
const { nativeCapable } = require("../utils/automod.js");

function debug(msg, meta) {
  try { require("../console/designerConsole").debug("AUTOMOD", msg, meta); } catch {}
}

module.exports = async (client) => {
  client.on("guildCreate", async (guild) => {
    try {
      if (!guild?.id) return;
      // Only nag when the bot can actually deliver on it.
      if (!nativeCapable(guild)) return;

      const owner = await guild.fetchOwner().catch(() => null);
      if (!owner) return;

      const prefix = client.config?.prefix || "!";
      const embed = new EmbedBuilder()
        .setColor(client.color || "#5865F2")
        .setTitle("Native AutoMod is available here")
        .setDescription(
          `I can set up moderation for you with **native Discord AutoMod rules** that block spam, ` +
          `mention-spam and profanity **before** messages are posted — surfaced in your Server Settings → AutoMod.\n\n` +
          `Nothing has been enabled automatically. Set it up with:\n` +
          `\`${prefix}automod enable\` — creates the native rules and turns the custom guards on\n\n` +
          `Then set a log channel with \`${prefix}automod logging #channel\`. ` +
          `Manage-Server roles are exempt, and you can remove the native rules anytime with \`${prefix}automod native off\`.`
        );

      await owner.send({ embeds: [embed] }).catch(() => {});
    } catch (err) {
      debug(`setup prompt failed — ${err?.message || err}`);
    }
  });
};
