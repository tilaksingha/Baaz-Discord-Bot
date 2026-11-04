const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags
} = require("discord.js");
const { convertTime } = require("../../utils/convert.js");
const emoji = require("../../emojis.js");

module.exports = {
  name: "queue",
  aliases: ["q"],
  category: "Music",
  description: "Show The Server Queue",
  args: false,
  usage: "",
  userPerms: [],
  owner: false,
  player: true,
  inVoiceChannel: false,
  sameVoiceChannel: false,
  slashOptions: [],

  async slashExecute(interaction, client) {
    const interactionWrapper = {
      guild: interaction.guild,
      channel: interaction.channel,
      author: interaction.user,
      member: interaction.member,
      createdTimestamp: interaction.createdTimestamp,
      reply: async (options) => {
        if (interaction.deferred) {
          return await interaction.editReply(options);
        } else if (interaction.replied) {
          return await interaction.followUp(options);
        } else {
          return await interaction.reply(options);
        }
      },
    };

    const args = [];
    if (interaction.options) {
      const options = interaction.options.data;
      for (const option of options) {
        if (option.value !== undefined) {
          args.push(option.value.toString());
        }
      }
    }

    const prefix = client.prefix;
    return this.execute(interactionWrapper, args, client, prefix);
  },

  async execute(message, args, client, prefix) {
    const player = client.manager.players.get(message.guild.id);

    if (!player.queue.current) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} Play A Song First.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const queue = player.queue;

    const multiple = 10;
    const pages = Math.ceil((queue.length || 1) / multiple);

    let page = 0;

    const current = queue.current;
    const currDuration = convertTime(current.length || 0);

    let totalDuration = current.length || 0;
    for (const track of queue) {
      if (track) totalDuration += (track.length || 0);
    }

    const cleanAuthor = (a) => a ? a.replace(/\s*-\s*Topic\s*$/i, '').trim() : 'Unknown Artist';

    const generateContainer = (page) => {
      const container = new ContainerBuilder();

      // Grand Header #
      const grandHeader = new TextDisplayBuilder()
        .setContent(`# ${client.emoji?.queue || "<:emoji_25:1546149359312310384>"} Queue`);
      container.addTextDisplayComponents(grandHeader);
      container.addSeparatorComponents(new SeparatorBuilder());

      // Currently Performing ##
      const currentHeader = new TextDisplayBuilder()
        .setContent(`## ${client.emoji?.headphones || "<:emoji_13:1546149656143331388>"} Now Playing`);
      const currentDetails = new TextDisplayBuilder()
        .setContent(
          `- **Track:** [${current.title}](${current.uri}) - \`${currDuration}\`\n` +
          `- **Author:** \`${cleanAuthor(current.author)}\``
        );
      container.addTextDisplayComponents(currentHeader);
      container.addTextDisplayComponents(currentDetails);
      container.addSeparatorComponents(new SeparatorBuilder());

      const start = page * multiple;
      const queueList = queue.slice(start, start + multiple);

      // Section Header ##
      const upcomingHeader = new TextDisplayBuilder()
        .setContent(`## ${client.emoji?.info || "<:emoji_7:1546090122037039125>"} Upcoming Tracks`);
      container.addTextDisplayComponents(upcomingHeader);

      if (queueList.length > 0) {
        const queueText = queueList.map((track, i) => {
          const trackNum = String(start + i + 1).padStart(2, '0');
          const req = track.requester ? track.requester.username : 'User';
          return `> - **\`${trackNum}.\`** [${track.title}](${track.uri}) - \`${convertTime(track.length)}\` - **by ${req}**`;
        }).join('\n');

        const queueDisplay = new TextDisplayBuilder()
          .setContent(`${queueText}`);
        container.addTextDisplayComponents(queueDisplay);
      } else {
        const emptyQueueDisplay = new TextDisplayBuilder()
          .setContent(`${client.emoji?.queue || "<:emoji_25:1546149359312310384>"}  **No more songs in the queue.**`);
        container.addTextDisplayComponents(emptyQueueDisplay);
      }

      container.addSeparatorComponents(new SeparatorBuilder());

      const totalSongsDisplay = new TextDisplayBuilder()
        .setContent(`-# **Total Songs: ${queue.length + 1} - Total Duration: \`${convertTime(totalDuration)}\`**`);
      container.addTextDisplayComponents(totalSongsDisplay);

      container.addSeparatorComponents(new SeparatorBuilder());

      const pageDisplay = new TextDisplayBuilder()
        .setContent(`-# **Page: ${page + 1} of ${Math.max(1, pages)} - Requested by ${message.author.username}**`);
      container.addTextDisplayComponents(pageDisplay);

      return container;
    };

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("home")
        .setEmoji(client.emoji?.home || "<:home:1436792989136584734>")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("previous")
        .setEmoji(client.emoji?.previous || "<:emoji_29:1546149289426690170>")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("next")
        .setEmoji(client.emoji?.skip || "<:emoji_15:1546149609867317259>")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("close")
        .setEmoji(client.emoji?.cross || "<:emoji_8:1546090120917155880>")
        .setStyle(ButtonStyle.Danger)
    );

    const components = [generateContainer(0)];
    if (queue.length > 10) {
      components.push(row);
    }

    const queueMsg = await message.channel.send({
      components,
      flags: MessageFlags.IsComponentsV2
    });

    if (queue.length > 10) {
      const collector = queueMsg.createMessageComponentCollector({
        filter: (b) => {
          if (b.user.id === message.author.id) return true;

          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.cross} Only ${message.author.tag} Can Use These Buttons!**`);

          const errorContainer = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          b.reply({
            components: [errorContainer],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
          });
          return false;
        },
        idle: 20000
      });

      collector.on("collect", async (button) => {
        if (!button.deferred) await button.deferUpdate().catch(() => { });

        if (button.customId === "previous") {
          page = page > 0 ? --page : pages - 1;
        } else if (button.customId === "home") {
          page = 0;
        } else if (button.customId === "next") {
          page = page + 1 < pages ? ++page : 0;
        } else if (button.customId === "close") {
          collector.stop();
          return await queueMsg.delete().catch(() => { });
        }

        const updatedComponents = [generateContainer(page), row];

        await queueMsg.edit({
          components: updatedComponents,
          flags: MessageFlags.IsComponentsV2
        }).catch(() => { });
      });

      collector.on("end", () => {
        queueMsg.edit({
          components: [generateContainer(page)]
        }).catch(() => { });
      });
    }
  }
};

