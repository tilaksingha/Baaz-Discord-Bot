const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags
} = require("discord.js");
const emoji = require("../../emojis");

module.exports = {
  name: "node",
  category: "Owner",
  description: "Shows Node Information.",
  botPrams: ["EMBED_LINKS"],
  args: false,
  usage: "",
  userPerms: [],
  owner: true,
  cooldown: 3,
  async execute(message, args, client, prefix) {
    const nodes = client.manager?.shoukaku?.nodes ? [...client.manager.shoukaku.nodes.values()] : [];

    if (nodes.length === 0 || !nodes[0].stats) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} Node: Disconnected**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const node = nodes[0];
    const status = node.stats ? "Connected" : "Disconnected";
    const uptime = node.stats ? new Date(node.stats.uptime).toISOString().slice(11, 19) : "N/A";
    const cpuLoad = node.stats ? (node.stats.cpu.lavalinkLoad * 100).toFixed(1) : "0";
    const ramUsed = node.stats ? Math.round(node.stats.memory.used / 1024 / 1024) : 0;
    const playing = node.stats?.playingPlayers || 0;
    const totalPlayers = node.stats?.players || 0;

    const nodeDisplay = new TextDisplayBuilder()
      .setContent(`**${client.emoji.check} Node:** \`${status}\` • **Players:** \`${playing}/${totalPlayers}\` • **CPU:** \`${cpuLoad}%\` • **RAM:** \`${ramUsed}MB\` • **Uptime:** \`${uptime}\``);

    const container = new ContainerBuilder()
      .addTextDisplayComponents(nodeDisplay);

    return message.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2
    });
  },
};
