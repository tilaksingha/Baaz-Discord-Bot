const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Collection,
  EmbedBuilder,
  PermissionsBitField,
  WebhookClient
} = require("discord.js");

const PrefixSchema = require("../models/PrefixSchema.js");
const BlacklistUserSchema = require("../models/BlacklistUserSchema.js");
const BlacklistServerSchema = require("../models/BlacklistServerSchema.js");
const NoPrefixSchema = require("../models/NoPrefixSchema.js");
const DjRoleSchema = require("../models/DjroleSchema.js");
const SetupSchema = require("../models/SetupSchema.js");
const IgnoreChannelSchema = require("../models/IgnoreChannelSchema.js");
const RestrictionSchema = require("../models/RestrictionSchema.js");
const PremiumGuildSchema = require("../models/PremiumGuildSchema.js");

// � commandUsage REMOVED completely.

module.exports = async (client) => {
  client.on("messageCreate", async (message) => {
    try {
      if (message.author.bot || !message.id) return;
      const inDM = !message.guild;

      const player = !inDM ? client.manager?.players.get(message.guild.id) : undefined;
      const updateData = !inDM ? await SetupSchema.findOne({ guildId: message.guild.id }) : null;
      if (updateData && updateData.channelId === message.channel.id) return;

      const isBlacklisted = await BlacklistUserSchema.findOne({ userId: message.author.id });
      if (isBlacklisted) return;

      if (!inDM) {
        const isServerBlacklisted = await BlacklistServerSchema.findOne({
          serverId: message.guild.id,
        });
        if (isServerBlacklisted) return;
      }

      // Prefix system (DMs use the default prefix)
      let data = !inDM ? await PrefixSchema.findOne({ serverId: message.guild.id }) : null;
      let prefix = data ? data.prefix : client.config.prefix;

      const npData = await NoPrefixSchema.findOne({ userId: message.author.id });
      if (!inDM) message.guild.prefix = prefix;

      const regex = new RegExp(`<@!?${client.user.id}>`);
      const pre = message.content.match(regex) ? message.content.match(regex)[0] : prefix;

      if (!npData && !message.content.startsWith(pre)) return;

      let args = !npData
        ? message.content.slice(pre.length).trim().split(/ +/)
        : message.content.startsWith(pre)
        ? message.content.slice(pre.length).trim().split(/ +/)
        : message.content.trim().split(/ +/);

      const cmd = args.shift()?.toLowerCase();
      const botTag = `<@${client.user.id}>`;

      if (!cmd && message.content === botTag) {
        if (inDM) return; // tag card is server-specific (needs guild appearance)
        // Per-server appearance (live member data first, audit copy + global fallback)
        const { getGuildAppearance, resolveGuildAppearance } = require("../utils/guildAppearance.js");
        const appearance = resolveGuildAppearance(client, await getGuildAppearance(message.guild.id), message.guild.members.me);
        const tagEmbed = new EmbedBuilder()
          .setColor(client.color)
          .setAuthor({
            name: `${client.user.username}`,
            iconURL: client.user.displayAvatarURL(),
          })
          .setThumbnail(client.user.displayAvatarURL())
          .setDescription(`
> **Prefix:** \`${prefix}\`

> Use **\`${prefix}help\`** to see all my commands.

Hello ${message.author}, Thanks for Using ${appearance.name}`)
            .setImage(appearance.banner)
          .setFooter({
            text: client.config.brandFooter || "Baaz ™ is Love",
            iconURL: message.author.displayAvatarURL(),
          });

        return message.reply({ embeds: [tagEmbed] });
      }

      const command =
        client.mcommands.get(cmd) ||
        client.mcommands.find((cmds) => cmds.aliases && cmds.aliases.includes(cmd));
      if (!command) return;
      // DMs only for commands explicitly flagged allowDM (e.g. Payments).
      if (inDM && !command.allowDM) return;

      // � Usage tracking removed completely.

      // Permission checks (servers only)
      if (!inDM && !["help", "stats", "ping", "invite", "support"].includes(cmd)) {
        const requiredPermissions = [
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.EmbedLinks,
          PermissionsBitField.Flags.Connect,
          PermissionsBitField.Flags.Speak,
        ];

        const missingPermissions =
          message.guild.members.me.permissions.missing(requiredPermissions);

        if (missingPermissions.length > 0) {
          return message.channel.send({
            embeds: [
              new EmbedBuilder()
                .setColor("Red")
                .setTitle("� Missing Permissions")
                .setDescription(
                  `I don't have the required permissions.\n\n${missingPermissions
                    .map((p) => `\`${p}\``)
                    .join(", ")}`),
            ],
          });
        }
      }

      // Premium checks (servers only — guild premium is server-bound)
      if (!inDM && command.premium) {
        const premiumData = await PremiumGuildSchema.findOne({ Guild: message.guild.id });

        if (!premiumData) {
          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setTitle("Premium Required")
                .setDescription(
                  `Hello, ${message.author}!\nYou've discovered an exclusive **premium command**.\n\n[Click here to upgrade](${client.config.supportServer || client.config.ssLink})`
                ),
            ],
          });
        }

        if (!premiumData.Permanent && Date.now() > premiumData.Expire) {
          await PremiumGuildSchema.deleteOne({ Guild: message.guild.id });

          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription(`Your premium subscription has expired.`),
            ],
          });
        }
      }

      // Cooldowns
      if (!client.config.ownerIDS.includes(message.author.id)) {
        if (!client.cooldowns) client.cooldowns = new Collection();
        if (!client.cooldowns.has(command.name))
          client.cooldowns.set(command.name, new Collection());

        const now = Date.now();
        const timestamps = client.cooldowns.get(command.name);
        const cooldownAmount = (command.cooldown || 5) * 1000;

        if (timestamps.has(message.author.id)) {
          const expirationTime = timestamps.get(message.author.id) + cooldownAmount;

          if (now < expirationTime) {
            const timeLeft = ((expirationTime - now) / 1000).toFixed(1);

            return message.channel
              .send({
                embeds: [
                  new EmbedBuilder()
                    .setColor(client.color)
                    .setDescription(`� Wait **${timeLeft}s** before using this again.`),
                ],
              })
              .then((msg) => setTimeout(() => msg.delete().catch(() => {}), 5000));
          }
        }

        timestamps.set(message.author.id, now);
        setTimeout(() => timestamps.delete(message.author.id), cooldownAmount);
      }

      if (
        !inDM &&
        command.userPermissions &&
        !message.member.permissions.has(PermissionsBitField.resolve(command.userPermissions))
      ) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.config.color)
              .setDescription(`� | You don't have permission for this command.`),
          ],
        });
      }

      if (
        !inDM &&
        command.botPermissions &&
        !message.guild.members.me.permissions.has(
          PermissionsBitField.resolve(command.botPermissions)
        )
      ) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.config.color)
              .setDescription(`� | I don't have required permissions.`),
          ],
        });
      }

      if (!inDM && command.inVc && !message.member.voice.channel) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.config.color)
              .setDescription("🎧 Join a voice channel first."),
          ],
        });
      }

      if (
        !inDM &&
        command.sameVc &&
        message.guild.members.me.voice.channel &&
        message.member.voice.channelId !== message.guild.members.me.voice.channel.id
      ) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.config.color)
              .setDescription("� | You must be in the same VC as me."),
          ],
        });
      }

      if (!inDM) {
      const restrictionData = await RestrictionSchema.findOne({
        guildId: message.guild.id,
      });

      if (restrictionData) {
        if (restrictionData.restrictedTextChannels.includes(message.channel.id)) {
          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.config.color)
                .setDescription("🚫 | Commands disabled here."),
            ],
          });
        }
      }

      const ignored = await IgnoreChannelSchema.findOne({
        guildId: message.guild.id,
        channelId: message.channel.id,
      });

      if (ignored) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.config.color)
              .setDescription("⚠� | Commands disabled in this channel."),
          ],
        });
      }
      }

      if (command.execute) {
        await command.execute(client, message, args);
      } else if (command.run) {
        await command.run(client, message, args, prefix, player);
      }

      const commandlogs = new WebhookClient({ url: `${client.config.cmd_log}` });
      const where = inDM
        ? `DM with ${message.author.tag} (${message.author.id})`
        : `Guild: ${message.guild.name} (${message.guild.id})\nChannel: ${message.channel.name} (${message.channel.id})`;
      commandlogs.send({
        embeds: [
          new EmbedBuilder()
            .setTitle("Command Logs")
            .setColor(client.color)
            .addFields([
              {
                name: "Information",
                value: `Author: ${message.author.tag}\nCommand: \`${command.name}\`\n${where}`,
              },
            ])
            .setThumbnail(inDM ? null : message.guild.iconURL({ dynamic: true })),
        ],
      });
    } catch (err) {
      try { require("../console/designerConsole").error("CMD", require("../console/designerConsole").shortError(err, 2)); } catch {}
      message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor("Red")
            .setDescription("� | An error occurred while executing the command."),
        ],
      });
    }
  });
};

