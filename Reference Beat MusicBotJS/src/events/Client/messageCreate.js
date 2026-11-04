const {
  PermissionsBitField,
  EmbedBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require("discord.js");
const cooldowns = new Map();

module.exports = {
  name: "messageCreate",
  once: false,
  run: async (client, message) => {
    if (message.author.bot || !message.guild) return;

    const isIgnored = client.db.ignorechannels.get(message.guild.id, message.channel.id);
    if (isIgnored) {
      return;
    }



    let prefix = client.prefix;
    const prefixData = client.db.prefixes.get(message.guild.id);
    if (prefixData?.prefix) prefix = prefixData.prefix;

    // AFK Status Removal (Welcome back on speaking)
    const authorAfk = client.db.afk?.get(message.guild.id, message.author.id);
    if (authorAfk) {
      const lowerContent = message.content.toLowerCase();
      const isAfkCommand = lowerContent.startsWith(`${prefix.toLowerCase()}afk`) ||
        lowerContent.startsWith(`${prefix.toLowerCase()}away`) ||
        lowerContent.startsWith(`<@!${client.user.id}> afk`) ||
        lowerContent.startsWith(`<@${client.user.id}> afk`);

      if (!isAfkCommand && (Date.now() - (authorAfk.timestamp || 0) > 3000)) {
        client.db.afk.delete(message.guild.id, message.author.id);

        if (message.member && message.member.manageable && message.member.displayName.startsWith("[AFK] ")) {
          try {
            const restoredNick = message.member.displayName.replace(/^\[AFK\]\s*/, '');
            await message.member.setNickname(restoredNick).catch(() => { });
          } catch { }
        }

        const timeAgo = authorAfk.timestamp ? `<t:${Math.floor(authorAfk.timestamp / 1000)}:R>` : 'Earlier';
        const welcomeDisplay = new TextDisplayBuilder()
          .setContent(
            `### ${client.emoji?.check || "👋"} Welcome Back!\n` +
            `Welcome Back <@${message.author.id}>, I Have Removed Your AFK Status.\n` +
            `- **Time Spent AFK:** ${timeAgo}`
          );

        const container = new ContainerBuilder().addTextDisplayComponents(welcomeDisplay);
        message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        }).then(m => {
          setTimeout(() => m.delete().catch(() => { }), 7000);
        }).catch(() => { });
      }
    }

    // AFK Mention Notification
    if (message.mentions.users.size > 0) {
      const afkMentions = [];
      for (const [userId, user] of message.mentions.users) {
        if (user.bot || userId === message.author.id) continue;
        const targetAfk = client.db.afk?.get(message.guild.id, userId);
        if (targetAfk) {
          afkMentions.push({ user, afk: targetAfk });
        }
      }

      if (afkMentions.length > 0) {
        const lines = afkMentions.map(({ user, afk }) => {
          const timeAgo = afk.timestamp ? `<t:${Math.floor(afk.timestamp / 1000)}:R>` : 'Recently';
          return `- **${user.username}** Is AFK: **${afk.reason}** (${timeAgo})`;
        }).join('\n');

        const afkDisplay = new TextDisplayBuilder()
          .setContent(`### ${client.emoji?.info || "💤"} Currently AFK\n${lines}`);

        const container = new ContainerBuilder().addTextDisplayComponents(afkDisplay);
        message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        }).catch(() => { });
      }
    }

    const mention = new RegExp(`^<@!?${client.user.id}>( |)$`);
    if (message.content.match(mention)) {
      const perms = message.channel.permissionsFor(client.user);
      if (!perms || !perms.has(PermissionsBitField.Flags.SendMessages) || !perms.has(PermissionsBitField.Flags.EmbedLinks)) {
        return;
      }

      let totalUsers = 0;
      try {
        if (client.cluster) {
          const results = await Promise.race([
            client.cluster.broadcastEval(c => c.guilds.cache.reduce((acc, g) => acc + (g.memberCount || 0), 0)),
            new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 500))
          ]);
          totalUsers = results.reduce((acc, count) => acc + count, 0);
        } else {
          totalUsers = client.guilds.cache.reduce((acc, g) => acc + (g.memberCount || 0), 0);
        }
      } catch {
        totalUsers = client.guilds.cache.reduce((acc, g) => acc + (g.memberCount || 0), 0);
      }

      if (!totalUsers || totalUsers === 0) {
        totalUsers = client.users.cache.size || 1;
      }

      const rawName = message.member?.displayName || message.author.displayName || message.author.username;
      const userName = rawName.replace(/([*_`~|\\])/g, '\\$1');
      const botName = client.user.username;

      const supportUrl = client.config?.links?.support || "https://discord.gg/afkontop";
      const inviteUrl = client.config?.links?.invite || `https://discord.com/oauth2/authorize?client_id=${client.user.id}&permissions=8&scope=bot%20applications.commands`;

      const greetDisplay = new TextDisplayBuilder()
        .setContent(`# ${client.emoji.emoji_25 || '<:emoji_25:1546149359312310384>'} Hey ! ${userName}. How You Doin`);

      const separator1 = new SeparatorBuilder();

      const infoDisplay = new TextDisplayBuilder()
        .setContent(
          `> Type \`${prefix}Help\` To View All Commands.\n` +
          `> Singing Music For \`${totalUsers.toLocaleString()}\` User's Live.`
        );

      const separator2 = new SeparatorBuilder();

      const beatDisplay = new TextDisplayBuilder()
        .setContent(`> I Am **${botName}** Discord Music Bot With Many Awesome Features, Buttons, Menus, a Context Menu, Support for Many Sources, and Customizable Settings`);

      const separator3 = new SeparatorBuilder();

      const footerDisplay = new TextDisplayBuilder()
        .setContent(`> **Made By [AFK](${supportUrl})**`);

      const buttonRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel("Support Server")
          .setStyle(ButtonStyle.Link)
          .setURL(supportUrl),
        new ButtonBuilder()
          .setLabel("Invite Bot")
          .setStyle(ButtonStyle.Link)
          .setURL(inviteUrl)
      );

      const container = new ContainerBuilder()
        .addTextDisplayComponents(greetDisplay)
        .addSeparatorComponents(separator1)
        .addTextDisplayComponents(infoDisplay)
        .addSeparatorComponents(separator2)
        .addTextDisplayComponents(beatDisplay)
        .addSeparatorComponents(separator3)
        .addTextDisplayComponents(footerDisplay)
        .addActionRowComponents(buttonRow);

      await message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(async () => {
        const embed = new EmbedBuilder()
          .setColor(client.config?.color || "#2b2d31")
          .setTitle(`# ${client.emoji.emoji_25 || '<:emoji_25:1546149359312310384>'} Hey ! ${userName}. How You Doin`)
          .setDescription(
            `> Type \`${prefix}Help\` To View All Commands.\n` +
            `> Singing Music For \`${totalUsers.toLocaleString()}\` User's Live.\n\n` +
            `-# I Am **Beat** Music Bot\n` +
            `> **Developed By [AFK](${supportUrl})**`
          );

        await message.channel.send({
          embeds: [embed],
          components: [buttonRow]
        }).catch(() => null);
      });
      return;
    }

    const hasNoPrefix = client.db.noprefix.getGlobal(message.author.id);

    let usedPrefix = '';
    if (message.content.startsWith(prefix)) {
      usedPrefix = prefix;
    } else if (message.content.match(new RegExp(`^<@!?${client.user.id}>`))) {
      usedPrefix = message.content.match(new RegExp(`^<@!?${client.user.id}>`))[0];
    } else if (!hasNoPrefix) {
      return;
    }

    const args = message.content.slice(usedPrefix.length).trim().split(/ +/);
    const commandName = args.shift()?.toLowerCase();
    if (!commandName) return;

    const command = client.commands.get(commandName)
      || client.commands.find(cmd => Array.isArray(cmd.aliases) ? cmd.aliases.includes(commandName) : cmd.aliases === commandName);

    if (!command) return;

    if (usedPrefix.length === 0 && commandName === 'i' && command.name === 'invites') {
      if (args.length > 1 || (args.length === 1 && !/^(<@!?\d+>|\d+)$/.test(args[0]))) {
        return;
      }
    }

    const isBlacklisted = client.db.blacklist.get(message.author.id);
    if (isBlacklisted) {
      const blacklistDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} You Have Been Blacklisted From Using The Bot!**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(blacklistDisplay);

      const reply = await message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(() => null);
      if (reply) setTimeout(() => reply.delete().catch(() => { }), 5000);
      return;
    }

    if (!cooldowns.has(command.name)) {
      cooldowns.set(command.name, new Map());
    }

    const now = Date.now();
    const timestamps = cooldowns.get(command.name);
    const cooldownAmount = (command.cooldown || 3) * 1000;

    if (timestamps.has(message.author.id)) {
      const expirationTime = timestamps.get(message.author.id) + cooldownAmount;

      if (now < expirationTime) {
        const timeLeft = ((expirationTime - now) / 1000).toFixed(1);

        const cooldownDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.warn} Please Wait ${timeLeft}S Before Using \`${command.name}\` Command Again.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(cooldownDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        }).then((msg) => {
          const delayTime = expirationTime - now;
          setTimeout(() => {
            msg.delete().catch(() => { });
          }, delayTime);
        });
      }
    }
    timestamps.set(message.author.id, now);
    setTimeout(() => timestamps.delete(message.author.id), cooldownAmount);

    const perms = message.channel.permissionsFor(client.user);
    if (!perms || !perms.has(PermissionsBitField.Flags.SendMessages)) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} I Don't Have \`SEND_MESSAGES\` Permission In This Channel To Execute The \`${command.name}\` Command.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return await message.author.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(() => { });
    }

    if (!perms.has(PermissionsBitField.Flags.EmbedLinks)) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} I Don't Have \`EMBED_LINKS\` Permission In This Channel To Execute The \`${command.name}\` Command.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return await message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(() => { });
    }

    if (command.args && !args.length) {
      let reply = `You Didn't Provide Any Arguments, ${message.author}!`;
      if (command.usage) {
        reply += `\nUsage: \`${prefix}${command.name} ${command.usage}\``;
      }

      const argsDisplay = new TextDisplayBuilder()
        .setContent(reply);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(argsDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(() => null);
    }

    const botMember = message.guild.members.me || (await message.guild.members.fetchMe().catch(() => null));
    if (command.botPerms && botMember && !botMember.permissions.has(PermissionsBitField.resolve(command.botPerms || []))) {
      const permDisplay = new TextDisplayBuilder()
        .setContent(`I Need The **\`${command.botPerms.join(', ')}\`** Permission(s) To Execute This Command.`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(permDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(() => null);
    }

    const isOwner = client.isOwner ? client.isOwner(message.author.id) : (client.config.ownerID?.includes(message.author.id) || client.owners?.includes(message.author.id));

    if (command.userPerms && !isOwner && !message.member?.permissions.has(PermissionsBitField.resolve(command.userPerms || []))) {
      const permDisplay = new TextDisplayBuilder()
        .setContent(`You Need The **\`${command.userPerms.join(', ')}\`** Permission(s) To Use This Command.`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(permDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(() => null);
    }

    if ((command.serverPremium || command.premium) && !isOwner) {
      if (!client.db.guildPremium?.isPremium(message.guild.id)) {
        const premiumDisplay = new TextDisplayBuilder()
          .setContent(
            `### ${client.emoji?.warn || "⭐"} **Premium Server Required**\n` +
            `This Command Is A **Server Premium** Feature.\n` +
            `Ask The Bot Owner To Grant Premium Access For This Server To Unlock Bot Customization Features!`
          );

        const container = new ContainerBuilder()
          .addTextDisplayComponents(premiumDisplay);

        return message.channel.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        }).catch(() => null);
      }
    }

    const { checkBotRank } = require("../../utils/permissionCheck");
    if (command.rank) {
      const hasRank = await checkBotRank(message.author.id, command.rank, client, command.name);
      if (!hasRank) return;
    } else if (command.owner && !isOwner) {
      return;
    }

    const player = client.manager.players.get(message.guild.id);
    if (command.player && !player) {
      const playerDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} There Is No Music Player Active In This Server.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(playerDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(() => null);
    }

    if (command.inVoiceChannel && !message.member?.voice?.channel) {
      const vcDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} You Must Be In A Voice Channel To Use This Command.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(vcDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(() => null);
    }

    if (command.sameVoiceChannel && player && message.member.voice?.channel?.id !== player.voiceId) {
      const sameVcDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} You Must Be In The Same Voice Channel As Me.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(sameVcDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      }).catch(() => null);
    }

    try {
      await command.execute(message, args, client, prefix);
    } catch (error) {
      console.error(`Error executing command ${command.name}:`, error);

      if (typeof client.sendErrorLog === "function") {
        client.sendErrorLog(error, {
          type: "Command Execution Error",
          command: command.name,
          author: message.author,
          guild: message.guild
        });
      }

      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} An Error Occurred While Executing This Command!**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      try {
        const perms = message.channel.permissionsFor(client.user);
        if (perms && perms.has(PermissionsBitField.Flags.SendMessages)) {
          if (perms.has(PermissionsBitField.Flags.EmbedLinks)) {
            await message.channel.send({
              components: [container],
              flags: MessageFlags.IsComponentsV2
            });
          } else {
            await message.channel.send({
              content: `**${client.emoji.warn} An error occurred while executing this command!**`
            });
          }
        }
      } catch (sendError) {
        if (sendError.code !== 50013) {
          console.error(`Failed to send error message:`, sendError);
        }
      }
    }
  },
};
