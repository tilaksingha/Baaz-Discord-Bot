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
const { checkBotRank } = require("../../utils/permissionCheck");

module.exports = {
  name: `nopaccess`,
  aliases: ["nopperms", "nop"],
  category: "Owner",
  description: "Add/Remove Global No-Prefix Access",
  args: false,
  usage: "<add/remove> <@user>",
  owner: false,
  rank: 'Admin',
  async execute(message, args, client, prefix) {
    if (!args[0]) {
      const usageDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji?.info || "ℹ️"} Usage: \`${prefix}Nop <Add|Remove|List|Status> [@User] [Duration]\`**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(usageDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const opt = args[0].toLowerCase();

    if (opt === `add` || opt === `a` || opt === `+`) {
      const user =
        message.mentions.users.first() || await client.users.fetch(args[1]).catch(() => null);

      if (!user) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.warn} Provide Me A Valid User.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      let expiresAt = null;
      const durationArg = args[2];

      if (durationArg) {
        const durationLower = durationArg.toLowerCase();

        if (durationLower === 'p' || durationLower === 'perm' || durationLower === 'permanent') {
          expiresAt = null;
        } else {
          const match = durationArg.match(/^(\d+)(h|hr|hrs|d|day|w|week|m|y|yr|yrs)$/i);
          if (match) {
            const value = parseInt(match[1]);
            const unit = match[2].toLowerCase();

            const now = Date.now();
            let milliseconds = 0;

            if (unit === 'h' || unit === 'hr' || unit === 'hrs') {
              milliseconds = value * 60 * 60 * 1000;
            }
            else if (unit === 'd' || unit === 'day') {
              milliseconds = value * 24 * 60 * 60 * 1000;
            }
            else if (unit === 'w' || unit === 'week') {
              milliseconds = value * 7 * 24 * 60 * 60 * 1000;
            }
            else if (unit === 'm') {
              milliseconds = value * 30 * 24 * 60 * 60 * 1000;
            }
            else if (unit === 'y' || unit === 'yr' || unit === 'yrs') {
              milliseconds = value * 365 * 24 * 60 * 60 * 1000;
            }

            expiresAt = new Date(now + milliseconds);
          } else {
            const errorDisplay = new TextDisplayBuilder()
              .setContent(
                `**${client.emoji.warn} Invalid Duration Format.**\n` +
                `**Examples:**\n` +
                `\`24h\` Or \`24hrs\` - 24 Hours\n` +
                `\`10d\` Or \`10day\` - 10 Days\n` +
                `\`2w\` Or \`2week\` - 2 Weeks\n` +
                `\`1m\` - 1 Month\n` +
                `\`1y\` Or \`1yr\` - 1 Year\n` +
                `\`permanent\` Or \`perm\` Or \`p\` - Permanent`
              );

            const container = new ContainerBuilder()
              .addTextDisplayComponents(errorDisplay);

            return message.reply({
              components: [container],
              flags: MessageFlags.IsComponentsV2
            });
          }
        }
      }

      const npData = client.db.noprefix.findOne({
        userId: user.id,
        guildId: "GLOBAL",
        noprefix: true
      });

      if (npData) {
        let newExpiresAt = null;

        if (expiresAt === null && npData.expiresAt === null) {
          newExpiresAt = null;
        } else if (expiresAt === null) {
          newExpiresAt = null;
        } else if (npData.expiresAt === null) {
          newExpiresAt = null;
        } else {
          const now = Date.now();
          const existingExpiry = new Date(npData.expiresAt).getTime();
          const remainingTime = Math.max(0, existingExpiry - now);
          const newDuration = expiresAt.getTime() - now;
          newExpiresAt = new Date(now + remainingTime + newDuration);
        }

        client.db.noprefix.updateOne(
          { userId: user.id, guildId: "GLOBAL", noprefix: true },
          { expiresAt: newExpiresAt }
        );

        const successMessage = newExpiresAt
          ? `**${client.emoji.check} Extended ${user}'s No Prefix Access, Now Expiring **\n**<t:${Math.floor(newExpiresAt.getTime() / 1000)}:R>**`
          : `**${client.emoji.check} Updated ${user}'s No Prefix Access To Permanent.**`;

        const successDisplay = new TextDisplayBuilder()
          .setContent(successMessage);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(successDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      client.db.noprefix.create({
        userId: user.id,
        guildId: "GLOBAL",
        noprefix: true,
        expiresAt: expiresAt,
      });

      const successMessage = expiresAt
        ? `**${client.emoji.check} Granted ${user} No Prefix Access, Expiring **\n**<t:${Math.floor(expiresAt.getTime() / 1000)}:R>.**`
        : `**${client.emoji.check} Granted ${user} No Prefix Access for permanent.**`;

      const successDisplay = new TextDisplayBuilder()
        .setContent(successMessage);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(successDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    if (opt === `remove` || opt === `r` || opt === `-`) {
      if (args[1]?.toLowerCase() === 'all') {
        const result = client.db.noprefix.deleteMany({
          guildId: "GLOBAL",
          noprefix: true
        });

        const count = result.deletedCount || 0;

        const successDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.check} Successfully Removed \`${count}\` User${count !== 1 ? 's' : ''} From No Prefix Access.**`);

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
          .setContent(`**${client.emoji.warn} Provide Me A Valid User Or Use 'all' To Remove Everyone.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const npData = client.db.noprefix.findOne({
        userId: user.id,
        guildId: "GLOBAL",
        noprefix: true
      });

      if (!npData) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} This User Doesn't Have No Prefix Access.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      client.db.noprefix.deleteOne({
        userId: user.id,
        guildId: "GLOBAL",
        noprefix: true
      });

      const successDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.check} Successfully Removed ${user} From No Prefix Access.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(successDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    if (opt === `list` || opt === `show`) {
      const data = client.db.noprefix.find({
        guildId: "GLOBAL",
        noprefix: true
      });

      if (!data.length) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} There Are No Users With No Prefix Access.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const usersPerPage = 7;
      const pages = Math.ceil(data.length / usersPerPage);
      let currentPage = 0;

      const createContainer = async (page) => {
        const start = page * usersPerPage;
        const end = start + usersPerPage;
        const currentUsers = data.slice(start, end);

        const userList = await Promise.all(
          currentUsers.map(async (x, i) => {
            const user = await client.users.fetch(x.userId).catch(() => null);
            const userName = user ? `[${user.username}](https://discord.com/users/${user.id}) - \`${user.id}\`` : `Unknown User - \`${x.userId}\``;

            let expiryText = '';
            if (x.expiresAt) {
              const expiryTimestamp = Math.floor(new Date(x.expiresAt).getTime() / 1000);
              expiryText = ` <t:${expiryTimestamp}:R>`;
            } else {
              expiryText = ' \`Never\`';
            }

            return `**\`${start + i + 1}.\`** ${userName} • Expires:${expiryText}`;
          })
        );

        const headerDisplay = new TextDisplayBuilder()
          .setContent(`**No Prefix Users (${data.length}) - Page ${page + 1}/${pages}**`);

        const separator = new SeparatorBuilder();

        const listDisplay = new TextDisplayBuilder()
          .setContent(userList.join('\n'));

        return new ContainerBuilder()
          .addTextDisplayComponents(headerDisplay)
          .addSeparatorComponents(separator)
          .addTextDisplayComponents(listDisplay);
        ;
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

      const msg = await message.channel.send({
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
    }

    if (opt === `status` || opt === `s` || opt === `check`) {
      const user =
        message.mentions.users.first() || await client.users.fetch(args[1]).catch(() => null);

      if (!user) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.warn} Provide Me A Valid User.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const npData = client.db.noprefix.findOne({
        userId: user.id,
        guildId: "GLOBAL",
        noprefix: true
      });

      if (!npData) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} ${user} Does Not Have No Prefix Access.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      let statusMessage;
      if (npData.expiresAt) {
        const expiryTimestamp = Math.floor(new Date(npData.expiresAt).getTime() / 1000);
        const now = Date.now();
        const expiryTime = new Date(npData.expiresAt).getTime();

        if (expiryTime <= now) {
          statusMessage = `**${client.emoji.info} ${user}'s No Prefix Access has expired.**`;
        } else {
          statusMessage = `**${client.emoji.check} ${user} has No Prefix Access, Expiring <t:${expiryTimestamp}:R>**.`;
        }
      } else {
        statusMessage = `**${client.emoji.check} ${user} has Permanent No Prefix Access**`;
      }

      const statusDisplay = new TextDisplayBuilder()
        .setContent(statusMessage);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(statusDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }
  },
};
