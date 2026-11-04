const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags
} = require("discord.js");

module.exports = {
  name: "restart",
  category: "Owner",
  aliases: ["reboot"],
  description: "Restart The Bot",
  args: false,
  usage: "",
  owner: true,

  async execute(message, args, client) {
    const isOwner = client.isOwner ? client.isOwner(message.author.id) : client.owners?.includes(message.author.id);
    if (!isOwner) return;

    const playingGuildsCount = [...client.manager.players.values()].filter(p => p.playing).length;
    const confirmMessage = playingGuildsCount === 0
      ? `**${client.emoji.warn} Are you sure you want to restart the bot?**`
      : `**${client.emoji.warn} Bot active in \`${playingGuildsCount}\` servers. Confirm restart?**`;

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("restart")
        .setLabel("Restart")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("cancel")
        .setLabel("Cancel")
        .setStyle(ButtonStyle.Secondary),
    );

    const container = new ContainerBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(confirmMessage))
      .addActionRowComponents(row);

    const msg = await message.channel.send({
      components: [container],
      flags: MessageFlags.IsComponentsV2
    }).catch(() => null);

    if (!msg) return;

    const collector = msg.createMessageComponentCollector({
      filter: (i) => i.user.id === message.author.id,
      time: 30000,
    });

    collector.on("collect", async (i) => {
      if (i.customId === "restart") {
        await i.update({
          components: [
            new ContainerBuilder()
              .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${client.emoji.load} Initializing Reboot Sequence...**`))
          ],
        });


        client.db.reboot.set(Date.now().toString(), {
          messageId: msg.id,
          channelId: message.channel.id,
          guildId: message.guild.id
        });

        await client.cluster.respawnAll();
      } else {
        await i.update({
          components: [
            new ContainerBuilder()
              .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${client.emoji.cross} Restart Operation Cancelled.**`))
          ]
        });
        collector.stop();
      }
    });
  },
};

