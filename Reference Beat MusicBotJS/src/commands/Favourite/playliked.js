const {
  ContainerBuilder,
  TextDisplayBuilder,
  MessageFlags
} = require("discord.js");

module.exports = {
  name: "playliked",
  category: "Favourite",
  description: "Play Your Favorite Songs",
  args: false,
  usage: "",
  aliases: ["pfav", "playfav", "playfavorites"],
  userPerms: [],
  owner: false,
  player: false,
  inVoiceChannel: true,
  sameVoiceChannel: true,

  async execute(message, args, client, prefix) {
    const userId = message.author.id;

    try {
      if (!message.member.voice.channel) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} You Must Be In A Voice Channel!**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const songs = client.db.liked.get(userId);
      if (!songs || !songs.length) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} You Don't Have Any Favorite Songs To Play!**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const { waitForNodeConnection, hasAvailableNodes } = require("../../utils/nodeUtils");

      if (!hasAvailableNodes(client.manager)) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} The Music Server Is Currently Unavailable. Please Try Again Later.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }


      let player = client.manager.players.get(message.guild.id);

      if (!player) {
        try {
          player = await client.manager.createPlayer({
            guildId: message.guild.id,
            voiceId: message.member.voice.channel.id,
            textId: message.channel.id,
            volume: 80,
            deaf: true,
          });
        } catch (createError) {
          console.error('Failed to create player:', createError);

          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.cross} Failed To Connect To The Music Server. Please Try Again Later.**`);

          const container = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          return message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        }
      } else {
        if (player.voiceId !== message.member.voice.channel.id) {
          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.cross} You Must Be In The Same Voice Channel As The Bot!**`);

          const container = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          return message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        }

        if (player.textId !== message.channel.id) {
          player.textId = message.channel.id;
        }
      }

      const loadingDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.load} Loading ${songs.length} Songs From Your Favorites...**`);

      const loadingContainer = new ContainerBuilder()
        .addTextDisplayComponents(loadingDisplay);

      const loadingMsg = await message.reply({
        components: [loadingContainer],
        flags: MessageFlags.IsComponentsV2
      });

      let loadedCount = 0;
      let errorCount = 0;
      const wasEmpty = player.queue.size === 0;

      const batchSize = 5;
      for (let i = 0; i < songs.length; i += batchSize) {
        const batch = songs.slice(i, i + batchSize);

        const batchPromises = batch.map(async (song) => {
          try {
            const result = await player.search(song.url || song.title, { requester: message.author });
            if (result.tracks && result.tracks.length > 0) {
              const track = result.tracks[0];
              player.queue.add(track);
              return { success: true };
            } else {
              return { success: false };
            }
          } catch (error) {
            console.error(`Error loading song ${song.url}:`, error);
            return { success: false };
          }
        });

        const batchResults = await Promise.all(batchPromises);

        batchResults.forEach(result => {
          if (result.success) {
            loadedCount++;
          } else {
            errorCount++;
          }
        });

        if (i + batchSize < songs.length) {
          const progressDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.load} Loaded \`${Math.min(i + batchSize, songs.length)}\` Songs Out Of \`${songs.length}\`.**`);

          const progressContainer = new ContainerBuilder()
            .addTextDisplayComponents(progressDisplay);

          await loadingMsg.edit({
            components: [progressContainer],
            flags: MessageFlags.IsComponentsV2
          });
        }
      }

      if (wasEmpty && loadedCount > 0 && !player.playing && !player.paused) {
        await player.play();
      }

      let resultText = `**${client.emoji.info} Loaded ${loadedCount} Songs From Your Favorites!**\n`;
      if (errorCount > 0) {
        resultText += `**${client.emoji.warn} Failed To Load ${errorCount} Songs**\n`;
      }
      if (player.playing && player.queue.length > loadedCount) {
        resultText += `**${client.emoji.info} Added To Queue - Will Play After Current Tracks**`;
      } else {
        resultText += `**${client.emoji.check} Now Playing Your Favorites !**`;
      }

      const resultDisplay = new TextDisplayBuilder()
        .setContent(resultText);

      const resultContainer = new ContainerBuilder()
        .addTextDisplayComponents(resultDisplay);

      await loadingMsg.edit({
        components: [resultContainer],
        flags: MessageFlags.IsComponentsV2
      });

    } catch (err) {
      console.error(err);

      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} An Error Occurred While Playing Your Favorites.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }
  }
};
