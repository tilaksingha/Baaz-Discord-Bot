const {
  ContainerBuilder,
  TextDisplayBuilder,
  MessageFlags
} = require("discord.js");

module.exports = {
  name: "like",
  category: "Favourite",
  description: "Add Current Song To Your Favorites",
  args: false,
  usage: "",
  aliases: ["fav", "favourite", "favorite"],
  userPerms: [],
  owner: false,
  player: true,
  inVoiceChannel: true,
  sameVoiceChannel: true,

  async execute(message, args, client, prefix) {
    const player = client.manager.players.get(message.guild.id);
    if (!player || !player.queue?.current) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} Nothing Is Playing Right Now.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const song = player.queue.current;
    const userId = message.author.id;

    try {
      let songs = client.db.liked.get(userId);

      const songExists = songs.find(s => s.url === song.uri);
      if (songExists) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} This Song Is Already In Your Favorites!**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      songs.push({
        title: song.title,
        url: song.uri,
        duration: song.length || song.duration,
        thumbnail: song.thumbnail,
        author: song.author
      });

      client.db.liked.set(userId, songs);

      const successDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.check} Added [${song.title}](${song.uri}) To Your Favorites!** `);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(successDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });

    } catch (err) {
      console.error(err);

      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} An Error Occurred While Saving To Favorites.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }
  }
};
