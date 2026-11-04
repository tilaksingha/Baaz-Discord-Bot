// Baaz ™ automod — native Discord AutoMod action logging.
// Baaz-managed rules ask Discord to post its OWN alert (SEND_ALERT_MESSAGE) into
// the guild's automod log channel, so a native enforcement stays auditable while
// the bot is offline. This listener therefore covers the executions that produced
// no such alert — chiefly foreign rules — and must never add a second entry to one
// Discord already logged. Native rules block before `messageCreate` fires, so it
// never duplicates a custom-engine log either. Separate listener: never touches
// command flow.

const { EmbedBuilder } = require("discord.js");
const Automod = require("../models/AutomodSchema.js");
const { getLogColor, getNativeAutomodActionColor } = require("../utils/logColors.js");

const ACTION_BLOCK = 1;
const ACTION_ALERT = 2;
const ACTION_TIMEOUT = 3;

function ruleHasAlertAction(rule) {
  const actions = rule?.actions;
  if (!Array.isArray(actions)) return false;
  return actions.some((a) => a?.type === ACTION_ALERT);
}

// True when Discord has already written this incident to the log channel:
//   * `alertSystemMessageId` is the id of the message Discord posted for this
//     execution's own SEND_ALERT_MESSAGE action (absent when the executed action
//     was not an alert) — direct evidence, checked first; or
//   * the executed rule itself carries an alert action, so the BLOCK execution of
//     the same incident (Discord delivers one execution per action, and the block
//     can arrive without an alert id) must not be logged a second time.
// Only the rule's REAL actions count as that second kind of evidence: a cached
// rule is inspected directly and a cold cache triggers one by-id fetch. Baaz's own
// recorded rule ids are deliberately NOT used — they prove a rule was ours, not
// that it alerts, and a rule created before the alert existed (or last edited
// while the log channel was unresolvable) would otherwise lose every incident
// silently. Anything that cannot be verified to carry the alert fails OPEN: a
// possible duplicate is always preferable to a silently lost audit entry.
async function alertAlreadyLogged(execution, guild) {
  if (execution?.alertSystemMessageId) return true;
  const ruleId = execution?.ruleId;
  if (!ruleId) return false;
  const cached = guild?.autoModerationRules?.cache?.get?.(ruleId) ?? null;
  if (cached) return ruleHasAlertAction(cached);
  let fetched = null;
  try {
    const rules = guild?.autoModerationRules;
    if (typeof rules?.fetch === "function") fetched = await rules.fetch(ruleId);
  } catch {
    fetched = null; // unknown rule / failed fetch is never "already logged"
  }
  // ruleHasAlertAction() is false for null, a Collection, or a rule without the
  // alert action, so every unverifiable outcome logs the incident here.
  return ruleHasAlertAction(fetched);
}

module.exports = async (client) => {
  client.on("autoModerationActionExecution", async (execution) => {
    try {
      const action = execution?.action;
      if (!action) return;
      // Only real enforcement (block/timeout) is an incident. An alert-only
      // execution IS the alert, never a second incident of its own.
      if (action.type !== ACTION_BLOCK && action.type !== ACTION_TIMEOUT) return;

      const guild = execution.guild;
      if (!guild?.id) return;

      const doc = await Automod.findOne({ guildId: guild.id }).lean().catch(() => null);
      const logId = doc?.logChannelId;
      if (!logId) return;

      // Discord already posted its own alert for this incident — a second entry
      // here would double every log line.
      if (await alertAlreadyLogged(execution, guild)) return;

      const ch = guild.channels.cache.get(logId) || await guild.channels.fetch(logId).catch(() => null);
      if (!ch?.isTextBased()) return;

      const actor = execution.userId ? `<@${execution.userId}> (\`${execution.userId}\`)` : "_unknown_";
      const channel = execution.channelId ? `<#${execution.channelId}>` : "_unknown_";
      const match = String(execution.matchedContent || execution.matchedKeyword || "").slice(0, 200) || "—";
      const actionName = action.type === ACTION_BLOCK ? "block" : "timeout";

      await ch.send({
        embeds: [new EmbedBuilder()
          .setColor(getNativeAutomodActionColor(action.type))
          .setTitle("Automod — native")
          .setDescription(
            `> **User:** ${actor}\n` +
            `> **Channel:** ${channel}\n` +
            `> **Rule:** \`${execution.ruleId || "unknown"}\`\n` +
            `> **Action:** \`${actionName}\`\n` +
            `> **Match:** ${match}`
          )
          .setTimestamp()],
      }).catch(() => {});
    } catch {
      // Native logging must never crash the gateway handler.
    }
  });
};
