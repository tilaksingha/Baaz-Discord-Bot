const { readdirSync, statSync } = require("fs");
const { Collection, MessageFlags, SlashCommandBuilder } = require("discord.js");
const path = require("path");

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (owner cleanup, keep for later restore) — prefix run kept
  name: "reload",
  aliases: ["rd-cmd","reload-commands","rd-commands","rdc"],
  description: "Reloads all prefix commands (Bot Owner Only)",
  category: "Owner",
  ownerOnly: true,
  run: async (client, message) => {
    try {
      // agar define nahi hai to naya set kar do
      if (!client.mcommands) client.mcommands = new Collection();
      if (!client.aliases) client.aliases = new Collection();
      if (!client.cooldowns) client.cooldowns = new Collection();

      // clear karna
      client.mcommands.clear();
      client.aliases.clear();
      client.cooldowns.clear();

      let loadedPrefixCommands = 0;
      const prefixCommandBasePath = path.join(__dirname, ".."); // src/commands

      // folders filter karo
      let prefixCommandFolders = [];
      try {
        prefixCommandFolders = readdirSync(prefixCommandBasePath).filter((name) =>
          statSync(path.join(prefixCommandBasePath, name)).isDirectory()
        );
      } catch {
        prefixCommandFolders = [];
      }

      const errors = [];

      for (const folder of prefixCommandFolders) {
        const folderPath = path.join(prefixCommandBasePath, folder);
        const commandFiles = readdirSync(folderPath).filter((f) => f.endsWith(".js"));

        for (const file of commandFiles) {
          try {
            const filePath = path.join(folderPath, file);
            delete require.cache[require.resolve(filePath)];
            const command = require(filePath);

            if (!command?.name || typeof command.name !== "string") continue;
            if (!command.run && !command.execute) continue;

            client.mcommands.set(command.name, command);
            loadedPrefixCommands++;

            if (Array.isArray(command.aliases)) {
              for (const alias of command.aliases) client.aliases.set(alias, command.name);
            }

            if (command.cooldown && !client.cooldowns.has(command.name)) {
              client.cooldowns.set(command.name, new Collection());
            }
          } catch (err) {
            errors.push(`Failed to load ${folder}/${file}: ${err?.stack || err}`);
          }
        }
      }

      if (errors.length) {
        await message.reply(
          `Reloaded ${loadedPrefixCommands} prefix commands with some errors:\n` +
          "```js\n" + errors.join("\n") + "\n```"
        );
      } else {
        await message.reply(`Successfully reloaded ${loadedPrefixCommands} prefix commands!`);
      }
    } catch (error) {
      await message.reply(
        "Failed to reload commands.\n" +
        "```js\n" + (error?.stack || error?.message || String(error)) + "\n```"
      );
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("reload")
    .setDescription("Reloads all prefix commands (Bot Owner Only)")
    .addStringOption((o) => o.setName("command").setDescription("Single command name to reload (omit to reload all)").setRequired(false)),

  slashRun: async (client, interaction) => {
    if (!client.config.ownerIDS.includes(interaction.user.id)) {
      return interaction.reply({ content: "� You are not authorized to use this command.", flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      if (!client.mcommands) client.mcommands = new Collection();
      if (!client.aliases) client.aliases = new Collection();
      if (!client.cooldowns) client.cooldowns = new Collection();

      const single = interaction.options.getString("command");
      const prefixCommandBasePath = path.join(__dirname, ".."); // src/commands

      const doLoadFile = (folder, file) => {
        const filePath = path.join(prefixCommandBasePath, folder, file);
        delete require.cache[require.resolve(filePath)];
        const command = require(filePath);
        if (!command?.name || typeof command.name !== "string") return null;
        if (!command.run && !command.execute) return null;
        client.mcommands.set(command.name, command);
        if (Array.isArray(command.aliases)) {
          for (const alias of command.aliases) client.aliases.set(alias, command.name);
        }
        if (command.cooldown && !client.cooldowns.has(command.name)) {
          client.cooldowns.set(command.name, new Collection());
        }
        return command.name;
      };

      // Single-command reload
      if (single) {
        let prefixCommandFolders = [];
        try {
          prefixCommandFolders = readdirSync(prefixCommandBasePath).filter((name) =>
            statSync(path.join(prefixCommandBasePath, name)).isDirectory()
          );
        } catch { prefixCommandFolders = []; }
        for (const folder of prefixCommandFolders) {
          const folderPath = path.join(prefixCommandBasePath, folder);
          const commandFiles = readdirSync(folderPath).filter((f) => f.endsWith(".js"));
          for (const file of commandFiles) {
            try {
              const filePath = path.join(folderPath, file);
              delete require.cache[require.resolve(filePath)];
              const command = require(filePath);
              if (command?.name === single || (Array.isArray(command?.aliases) && command.aliases.includes(single))) {
                client.mcommands.set(command.name, command);
                if (Array.isArray(command.aliases)) {
                  for (const alias of command.aliases) client.aliases.set(alias, command.name);
                }
                return interaction.editReply(`Successfully reloaded \`${command.name}\`!`);
              }
            } catch (err) {
              return interaction.editReply("Failed to reload command.\n```js\n" + (err?.stack || err?.message || String(err)) + "\n```");
            }
          }
        }
        return interaction.editReply(`Command \`${single}\` not found.`);
      }

      // Full reload (mirrors prefix run)
      client.mcommands.clear();
      client.aliases.clear();
      client.cooldowns.clear();

      let loadedPrefixCommands = 0;
      let prefixCommandFolders = [];
      try {
        prefixCommandFolders = readdirSync(prefixCommandBasePath).filter((name) =>
          statSync(path.join(prefixCommandBasePath, name)).isDirectory()
        );
      } catch {
        prefixCommandFolders = [];
      }
      const errors = [];
      for (const folder of prefixCommandFolders) {
        const folderPath = path.join(prefixCommandBasePath, folder);
        const commandFiles = readdirSync(folderPath).filter((f) => f.endsWith(".js"));
        for (const file of commandFiles) {
          try {
            const loaded = doLoadFile(folder, file);
            if (loaded) loadedPrefixCommands++;
          } catch (err) {
            errors.push(`Failed to load ${folder}/${file}: ${err?.stack || err}`);
          }
        }
      }
      if (errors.length) {
        await interaction.editReply(
          `Reloaded ${loadedPrefixCommands} prefix commands with some errors:\n` +
          "```js\n" + errors.join("\n").slice(0, 1800) + "\n```"
        );
      } else {
        await interaction.editReply(`Successfully reloaded ${loadedPrefixCommands} prefix commands!`);
      }
    } catch (error) {
      await interaction.editReply(
        "Failed to reload commands.\n" +
        "```js\n" + (error?.stack || error?.message || String(error)).slice(0, 1800) + "\n```"
      ).catch(() => {});
    }
  },
};
