const {
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");
const lodash = require("lodash");
const emoji = require("../../emojis");

module.exports = {
  name: `blacklist`,
  aliases: ["bl"],
  category: "Owner",
  description: "Blacklist Users",
  args: false,
  usage: "",
  owner: true,
  async execute(message, args, client, prefix) {
    const isOwner = client.isOwner ? client.isOwner(message.author.id) : client.owners?.includes(message.author.id);
    if (!isOwner) {
      return;
    }

    if (!args[0]) {
      const usageDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.info} Usage: \`${prefix}Blacklist <Add|Remove|List> [User/Guild ID] [Reason]\`**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(usageDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const opt = args[0].toLowerCase();

    if (opt === `list` || opt === `l` || opt === `show`) {
      const blacklistedUsers = client.db.blacklist.getAll();

      if (blacklistedUsers.length === 0) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} No Users Are Currently Blacklisted.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const usersPerPage = 10;
      const pages = Math.ceil(blacklistedUsers.length / usersPerPage);
      let currentPage = 0;

      const createContainer = async (page) => {
        const start = page * usersPerPage;
        const end = start + usersPerPage;
        const currentUsers = blacklistedUsers.slice(start, end);

        const userList = await Promise.all(
          currentUsers.map(async (data, i) => {
            const user = await client.users.fetch(data.userId).catch(() => null);
            return user ? `**\`${start + i}\` | ${user.tag} (\`${user.id}\`)**` : `**\`${start + i}.\` Unknown User (\`${data.userId}\`)**`;
          })
        );

        const headerDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.check} Blacklisted Users (${blacklistedUsers.length}) - Page ${page + 1}/${pages}**`);

        const separator = new SeparatorBuilder();

        const listDisplay = new TextDisplayBuilder()
          .setContent(userList.join('\n'));

        return new ContainerBuilder()
          .addTextDisplayComponents(headerDisplay)
          .addSeparatorComponents(separator)
          .addTextDisplayComponents(listDisplay);
      };

      const components = [await createContainer(currentPage)];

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

      const msg = await message.reply({
        components,
        flags: MessageFlags.IsComponentsV2
      });

      if (pages > 1) {
        const collector = msg.createMessageComponentCollector({
          filter: (i) => i.user.id === message.author.id,
          time: 60000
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

          const updatedComponents = [await createContainer(currentPage)];
          if (pages > 1) {
            updatedComponents.push(components[1]);
          }

          await interaction.update({
            components: updatedComponents,
            flags: MessageFlags.IsComponentsV2
          });
        });

        collector.on('end', async () => {
          const finalComponents = [await createContainer(currentPage)];
          msg.edit({ components: finalComponents }).catch(() => { });
        });
      }
    } else if (opt === `add` || opt === `a` || opt === `+`) {
      const user =
        message.mentions.users.first() || await client.users.fetch(args[1]).catch(() => null);

      if (!user) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**Provide Me A Valid User**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const existing = client.db.blacklist.get(user.id);

      if (existing) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} This User Is Already Blacklisted.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      client.db.blacklist.set(user.id, { developer: message.author.id });

      const successDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.check} Added ${user} To Blacklist.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(successDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    } else if (opt === `remove` || opt === `r` || opt === `-`) {
      if (args[1] && args[1].toLowerCase() === 'all') {
        const blacklistedUsers = client.db.blacklist.getAll();

        if (blacklistedUsers.length === 0) {
          const infoDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.info} No Users Are Currently Blacklisted.**`);

          const container = new ContainerBuilder()
            .addTextDisplayComponents(infoDisplay);

          return message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        }

        const count = blacklistedUsers.length;
        blacklistedUsers.forEach(u => client.db.blacklist.delete(u.userId));

        const successDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.check} Successfully Removed All \`${count}\` Users From The Blacklist.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(successDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const user =
        message.mentions.users.first() || await client.users.fetch(args[1]).catch(() => null);

      if (!user) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**Provide Me A Valid User Or Use 'all' To Remove Everyone**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const blData = client.db.blacklist.get(user.id);

      if (!blData) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} This User Is Not Blacklisted.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      client.db.blacklist.delete(user.id);

      const successDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.check} Successfully Removed ${user} From My Blacklist.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(successDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }
  },
};
