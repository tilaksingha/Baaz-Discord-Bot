const fs = require("fs");
const path = require("path");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags,
  REST,
  Routes
} = require("discord.js");

module.exports = {
  name: "reload",
  category: "Owner",
  aliases: ["rd", "reloadall", "rdall"],
  description: "Reloads Command",
  args: false,
  usage: "<command|all|everything>",
  owner: true,

  async execute(message, args, client, prefix) {

    const isOwner = client.isOwner ? client.isOwner(message.author.id) : client.owners?.includes(message.author.id);
    if (!isOwner) return;
    const target = args[0]?.toLowerCase();
    if (!target) {
      const container = new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `**${client.emoji.warn} Usage: \`${prefix || client.prefix || "."}Reload <Command | All | Everything>\`**`
          )
        );
      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }
    await this.processReload(message, target, client);
  },

  async processReload(message, target, client) {
    const isInteraction = !!message.applicationId;
    const author = message.author || message.user;

    const reply = async (content) => {
      const container = new ContainerBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(content));

      const payload = {
        components: [container],
        flags: MessageFlags.IsComponentsV2
      };

      if (isInteraction) {
        if (message.deferred || message.replied) return await message.editReply(payload).catch(() => { });
        return await message.reply(payload).catch(() => { });
      }
      return await message.reply(payload).catch(async () => {
        return await message.channel?.send(payload).catch(() => { });
      });
    };

    if (target === "all" || target === "everything") {
      try {
        let stats = { commands: 0, slash: 0, events: 0, others: 0 };

        const clearCache = (dir) => {
          if (!fs.existsSync(dir)) return;
          const files = fs.readdirSync(dir);
          for (const file of files) {
            const fullPath = path.join(dir, file);
            if (fs.lstatSync(fullPath).isDirectory()) {
              clearCache(fullPath);
            } else if (file.endsWith(".js")) {
              try {
                const resolved = require.resolve(fullPath);
                delete require.cache[resolved];
                stats.others++;
              } catch (e) { }
            }
          }
        };

        const coreDirs = ["schema", "utils", "loaders", "structures", "custom"];
        for (const dir of coreDirs) {
          clearCache(path.join(process.cwd(), "src", dir));
        }

        try {
          const configPath = require.resolve("../../config.js");
          delete require.cache[configPath];
          client.config = require("../../config.js");
          stats.others++;
        } catch (e) { }

        const commandsDir = path.join(process.cwd(), "src/commands");
        client.commands.clear();
        client.slashCommands.clear();
        if (client.aliases) client.aliases.clear();

        const categories = fs.readdirSync(commandsDir);
        for (const category of categories) {
          const catPath = path.join(commandsDir, category);
          if (!fs.lstatSync(catPath).isDirectory()) continue;

          const cmdFiles = fs.readdirSync(catPath).filter(f => f.endsWith(".js"));
          for (const file of cmdFiles) {
            const cmdPath = path.join(catPath, file);
            try {
              const resolved = require.resolve(cmdPath);
              delete require.cache[resolved];
              const command = require(resolved);
              stats.commands++;

              if (command.name) {
                client.commands.set(command.name, command);
                if (command.aliases) {
                  const aliases = Array.isArray(command.aliases) ? command.aliases : [command.aliases];
                  aliases.forEach(alias => client.aliases?.set(alias, command.name));
                }
              }
            } catch (e) {
              console.error(`Error loading command ${file}:`, e);
            }
          }
        }

        const eventDirs = ["Client", "Node", "Players"];
        for (const dir of eventDirs) {
          const evPath = path.join(process.cwd(), `src/events/${dir}`);
          if (fs.existsSync(evPath)) {
            const files = fs.readdirSync(evPath).filter(f => f.endsWith(".js"));
            for (const file of files) {
              try {
                const fullEvPath = require.resolve(path.join(evPath, file));
                delete require.cache[fullEvPath];
                stats.events++;
              } catch (e) { }
            }
          }
        }

        return await reply(
          `**${client.emoji.check} System Reload Successful: \`${stats.commands}\` Commands, \`${stats.events}\` Events, \`${stats.others}\` Core Files.**`
        );

      } catch (err) {
        console.error(err);
        return await reply(
          `**${client.emoji.cross} Global Reload Failed: ${err.message}**`
        );
      }
    }

    const command = client.commands.get(target) ||
      (client.aliases?.get(target) ? client.commands.get(client.aliases.get(target)) : null) ||
      (typeof client.commands.find === "function"
        ? client.commands.find(c => c.aliases?.includes(target))
        : Array.from(client.commands.values()).find(c => c.aliases?.includes(target)));
    if (!command) {
      return await reply(
        `**${client.emoji.cross} Could Not Find Command: \`${target}\`**`
      );
    }

    try {
      const categoryPath = path.join(process.cwd(), "src/commands", command.category);
      const files = fs.readdirSync(categoryPath);
      const fileName = files.find(f => f.toLowerCase() === `${command.name.toLowerCase()}.js`) || `${command.name}.js`;
      const cmdPath = path.resolve(categoryPath, fileName);

      delete require.cache[require.resolve(cmdPath)];
      const newCmd = require(cmdPath);

      if (client.aliases) {
        client.aliases.forEach((val, key) => {
          if (val === command.name) client.aliases.delete(key);
        });
      }

      client.commands.set(newCmd.name, newCmd);

      if (newCmd.aliases) {
        const aliases = Array.isArray(newCmd.aliases) ? newCmd.aliases : [newCmd.aliases];
        aliases.forEach(alias => client.aliases?.set(alias, newCmd.name));
      }

      return await reply(
        `**${client.emoji.check} Successfully Reloaded \`${newCmd.name}\` [${newCmd.category}]**`
      );
    } catch (err) {
      console.error(err);
      return await reply(
        `**${client.emoji.cross} Failed To Reload \`${command.name}\`: ${err.message}**`
      );
    }
  }
};
