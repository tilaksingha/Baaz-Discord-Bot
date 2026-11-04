const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags,
  EmbedBuilder
} = require("discord.js");
const config = require("../config.js");

const cooldowns = new Set();

/**
 * Sends formatted error logs to the designated error logs channel using Components V2.
 * @param {import("discord.js").Client} client 
 * @param {Error|any} error 
 * @param {object} context 
 */
async function sendErrorLog(client, error, context = {}) {
  try {
    if (!client) return;

    const errorStr = error?.stack || error?.message || String(error) || "Unknown error";

    // Skip common network timeouts / benign connection resets
    if (
      errorStr.includes("UND_ERR_CONNECT_TIMEOUT") ||
      errorStr.includes("Session not found") ||
      errorStr.includes("fetch failed") ||
      errorStr.includes("WebSocket connection closed") ||
      errorStr.includes("Unknown Message") ||
      errorStr.includes("Unknown interaction")
    ) {
      return;
    }

    // Debounce to prevent flooding
    const hash = `${context.type || "error"}_${error?.message || errorStr}`.slice(0, 100);
    if (cooldowns.has(hash)) return;
    cooldowns.add(hash);
    setTimeout(() => cooldowns.delete(hash), 10_000);

    const channelId = config.error_logs_channel || "1551515657957281893";
    const errorMessage = error?.message || String(error) || "Unknown Error";
    let stackTrace = error?.stack || "No stack trace available";
    if (stackTrace.length > 1200) {
      stackTrace = stackTrace.slice(0, 1190) + "\n...[truncated]";
    }

    // Header component
    const headerDisplay = new TextDisplayBuilder()
      .setContent(`### ${client.emoji?.cross || client.emoji?.error || "❌"} Error encountered`);

    // Context metadata components
    const details = [];
    if (context.type) {
      details.push(`- ${client.emoji?.wickarrow || "▸"} **Error Type:** \`${context.type}\``);
    }
    if (context.command) {
      details.push(`- ${client.emoji?.wickarrow || "▸"} **Command:** \`${context.command}\``);
    }
    if (context.author) {
      const authorId = context.author.id || "N/A";
      const authorTag = context.author.tag || context.author.username || "Unknown";
      details.push(`- ${client.emoji?.wickarrow || "▸"} **Executor:** \`${authorTag.toUpperCase()}\` [ \`${authorId}\` ] • <@${authorId}>`);
    }
    if (context.guild) {
      const guildId = context.guild.id || "N/A";
      const guildName = context.guild.name || "Unknown";
      details.push(`- ${client.emoji?.wickarrow || "▸"} **Server:** \`${guildName}\` [ \`${guildId}\` ]`);
    }

    const container = new ContainerBuilder()
      .addTextDisplayComponents(headerDisplay)
      .addSeparatorComponents(new SeparatorBuilder());

    if (details.length > 0) {
      container
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(details.join("\n")))
        .addSeparatorComponents(new SeparatorBuilder());
    }

    const errorMsgDisplay = new TextDisplayBuilder()
      .setContent(`- ${client.emoji?.wickarrow || "▸"} **Error Message:**\n\`\`\`\n${errorMessage.slice(0, 1000)}\n\`\`\``);

    const stackDisplay = new TextDisplayBuilder()
      .setContent(`- ${client.emoji?.wickarrow || "▸"} **Stack Trace:**\n\`\`\`js\n${stackTrace}\n\`\`\``);

    container
      .addTextDisplayComponents(errorMsgDisplay)
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(stackDisplay);

    const fallbackEmbed = new EmbedBuilder()
      .setTitle("Error encountered")
      .setDescription(
        (details.length > 0 ? `${details.join("\n")}\n\n` : "") +
        `**Error:** \`${errorMessage.slice(0, 500)}\`\n\`\`\`js\n${stackTrace.slice(0, 1000)}\n\`\`\``
      )
      .setTimestamp();

    let sent = false;
    try {
      const channel = client.channels?.cache?.get(channelId) || await client.channels?.fetch?.(channelId).catch(() => null);
      if (channel && typeof channel.send === "function") {
        await channel.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        }).catch(async (err) => {
          console.error(`[Error Logger] Failed to send components V2 to channel ${channelId}, using fallback embed:`, err.message);
          await channel.send({ embeds: [fallbackEmbed] });
        });
        sent = true;
      }
    } catch (chanErr) {
      console.error(`[Error Logger] Failed to send to channel ${channelId}:`, chanErr.message);
    }
  } catch (err) {
    console.error("[Error Logger] Internal failure:", err);
  }
}

module.exports = sendErrorLog;
