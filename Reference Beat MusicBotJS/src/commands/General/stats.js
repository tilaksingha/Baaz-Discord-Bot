const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags,
  version: djsVersion,
} = require("discord.js");
const os = require("os");
const moment = require("moment");
require("moment-duration-format");
const emoji = require("../../emojis");

module.exports = {
  name: "stats",
  category: "General",
  description: "Show Detailed Bot Statistics",
  args: false,
  usage: "",
  aliases: ["statistics", "botinfo", "bi"],
  userPerms: [],
  owner: false,
  async execute(message, args, client, prefix) {
    const guildCount = client.guilds.cache.size;
    const userCount = client.users.cache.size;
    const shardId = (message.guild?.shardId || 0) + 1;
    const totalShards = client.shard?.count || 1;

    const manager = client.manager;
    const players = Array.from(manager?.players?.values() || []);
    const totalPlayers = players.length;
    const playingPlayers = players.filter(p => p.playing).length;
    const idlePlayers = totalPlayers - playingPlayers;

    const processUptime = process.uptime();
    let uptime;
    if (processUptime >= 86400) {
      uptime = moment.duration(processUptime * 1000).format("d[d] h[h] m[m]");
    } else if (processUptime >= 3600) {
      uptime = moment.duration(processUptime * 1000).format("h[h] m[m] s[s]");
    } else {
      uptime = moment.duration(processUptime * 1000).format("m[m] s[s]");
    }

    const cpuModel = os.cpus()[0]?.model ? os.cpus()[0].model.split(' @')[0].trim() : "Unknown";
    const platform = os.platform().charAt(0).toUpperCase() + os.platform().slice(1);

    const load = os.loadavg();
    const systemLoad = ((load[0] * 100) / (os.cpus().length || 1)).toFixed(1);

    const processRam = (process.memoryUsage().rss / 1024 / 1024).toFixed(2);

    const numb = (n) => client.numb ? client.numb(n) : n;
    const dot = "<:dot:1546791451164278784>";

    const headerDisplay = new TextDisplayBuilder()
      .setContent(`# <:icon_2:1546081605855219732> ${client.user.username}'s Live Statistics`);

    const separator1 = new SeparatorBuilder();

    const botStatsDisplay = new TextDisplayBuilder().setContent(
      `## ${client.emoji?.categories || emoji.categories || "<:emoji_28:1546149312701005925>"} **Bot Overview**\n` +
      `> ${dot} **Servers:** \`${numb(guildCount)}\`\n` +
      `> ${dot} **Users:** \`${numb(userCount)}\`\n` +
      `> ${dot} **Shards:** \`${shardId} / ${totalShards}\`\n` +
      `> ${dot} **Gateway Latency:** \`${client.ws?.ping ?? 0}ms\`\n` +
      `> ${dot} **Uptime:** \`${uptime}\``
    );

    const separator2 = new SeparatorBuilder();

    const playerStatsDisplay = new TextDisplayBuilder().setContent(
      `## ${client.emoji?.music || emoji.music || "<:emoji_21:1546149492313563217>"} **Audio Engine**\n` +
      `> ${dot} **Total Players:** \`${totalPlayers}\`\n` +
      `> ${dot} **Playing Sessions:** \`${playingPlayers}\`\n` +
      `> ${dot} **Idle Sessions:** \`${idlePlayers}\``
    );

    const separator3 = new SeparatorBuilder();

    const systemStatsDisplay = new TextDisplayBuilder().setContent(
      `## ${client.emoji?.cpu || emoji.cpu || "<:emoji_12:1546149679027462227>"} **System Infrastructure**\n` +
      `> ${dot} **Platform:** \`${platform}\`\n` +
      `> ${dot} **CPU Model:** \`${cpuModel || "Unknown"}\`\n` +
      `> ${dot} **CPU Load:** \`${systemLoad}%\`\n` +
      `> ${dot} **Memory Usage:** \`${processRam} MB\`\n` +
      `> ${dot} **Node.js:** \`${process.version}\`\n` +
      `> ${dot} **Discord.js:** \`v${djsVersion}\``
    );

    const container = new ContainerBuilder()
      .addTextDisplayComponents(headerDisplay)
      .addSeparatorComponents(separator1)
      .addTextDisplayComponents(botStatsDisplay)
      .addSeparatorComponents(separator2)
      .addTextDisplayComponents(playerStatsDisplay)
      .addSeparatorComponents(separator3)
      .addTextDisplayComponents(systemStatsDisplay);

    return message.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2
    });
  }
};
