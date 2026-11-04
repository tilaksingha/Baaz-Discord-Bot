const {
  MessageFlags,
  ButtonBuilder,
  ActionRowBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder
} = require("discord.js");
const load = require("lodash");
const emoji = require("../../emojis");

module.exports = {
  name: "serverlist",
  category: "Owner",
  description: "Listing Of Servers",
  aliases: ["sl", "servers"],
  args: false,
  usage: "<string>",
  permission: [],
  owner: true,
  async execute(message, args, client, prefix) {
    const isOwner = client.isOwner ? client.isOwner(message.author.id) : client.owners?.includes(message.author.id);
    if (!isOwner) {
      return;
    }

    const guilds = Array.from(client.guilds.cache.values()).sort((a, b) => b.memberCount - a.memberCount);

    if (guilds.length === 0) {
      const infoDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.info} No Servers Found.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(infoDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const serversPerPage = 10;
    const pages = Math.ceil(guilds.length / serversPerPage);
    let currentPage = 0;

    const createContainer = (page) => {
      const start = page * serversPerPage;
      const end = start + serversPerPage;
      const currentGuilds = guilds.slice(start, end);

      const serverList = currentGuilds.map((guild, i) => {
        return `**\`${start + i + 1}\`** : \`${guild.name}\` [ \`${guild.id}\` ] • \`${guild.memberCount}\` Members`;
      });

      const headerDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.info} ${message.client.user.username} Server List (${guilds.length}) - Page ${page + 1}/${pages}**`);

      const separator = new SeparatorBuilder();

      const listDisplay = new TextDisplayBuilder()
        .setContent(serverList.join('\n'));

      return new ContainerBuilder()
        .addTextDisplayComponents(headerDisplay)
        .addSeparatorComponents(separator)
        .addTextDisplayComponents(listDisplay);
    };

    const components = [createContainer(currentPage)];

    if (pages > 1) {
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('home')
          .setEmoji(client.emoji?.home || "<:home:1436792989136584734>")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('prev')
          .setEmoji(client.emoji?.previous || "<:emoji_29:1454496585432961140>")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('next')
          .setEmoji(client.emoji?.skip || "<:emoji_15:1454496522224795925>")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('close')
          .setEmoji(client.emoji?.cross || "<:emoji_8:1454496683198120062>")
          .setStyle(ButtonStyle.Danger)
      );
      components.push(row);
    }

    const msg = await message.channel.send({
      components,
      flags: MessageFlags.IsComponentsV2
    });

    if (pages > 1) {
      const collector = msg.createMessageComponentCollector({
        filter: (i) => {
          if (i.user.id === message.author.id) return true;

          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.cross} Only ${message.author.tag} Can Use This Button.**`);

          const errorContainer = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          i.reply({
            components: [errorContainer],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
          });
          return false;
        },
        time: 60000 * 5,
        idle: 30000
      });

      collector.on('collect', async (interaction) => {
        if (interaction.customId === 'close') {
          collector.stop();
          return await interaction.message.delete().catch(() => { });
        } else if (interaction.customId === 'home') {
          currentPage = 0;
        } else if (interaction.customId === 'prev') {
          currentPage = (currentPage - 1 + pages) % pages;
        } else if (interaction.customId === 'next') {
          currentPage = (currentPage + 1) % pages;
        }

        const updatedComponents = [createContainer(currentPage)];
        if (pages > 1) {
          updatedComponents.push(components[1]);
        }

        await interaction.update({
          components: updatedComponents,
          flags: MessageFlags.IsComponentsV2
        });
      });

      collector.on('end', async () => {
        const finalComponents = [createContainer(currentPage)];
        msg.edit({ components: finalComponents }).catch(() => { });
      });
    }
  },
};
