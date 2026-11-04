const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const { inspect } = require(`util`);
module.exports = {
    name: "eval",
    aliases: ["jsk","brahmastra"],
    description: "Eval Command",
    category: "Owner",
    ownerOnly: true,
    run: async (client, message, args, prefix) => {
      let sumant = ['761459615408979989'];
      if (!sumant.includes(message.author.id)) return;
        else{
            if(!args[0])
            {
                return message.channel.send({embeds : [new EmbedBuilder().setColor(client.color).setDescription(`<:Warn:1466122055408681228> | Provide me something to evaluate`)]})
            }
            let ok;
            try{
                ok = await eval(args.join(' '));
                ok = inspect(ok,{depth : 0});
            } catch(e) { ok = inspect(e,{depth : 0}) }
            let em = new EmbedBuilder().setColor(client.color).setDescription(`\`\`\`js\n${ok}\`\`\``);
            return message.channel.send({embeds : [em]});
        }
    },

    // ---------- slash path ----------
    data: new SlashCommandBuilder()
        .setName("eval")
        .setDescription("Eval Command")
        .addStringOption((o) => o.setName("code").setDescription("Code to evaluate").setRequired(true)),

    slashRun: async (client, interaction) => {
        let sumant = ['761459615408979989'];
        if (!sumant.includes(interaction.user.id)) {
            return interaction.reply({ content: "‚å You are not authorized to use this command.", flags: MessageFlags.Ephemeral });
        }
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const code = interaction.options.getString("code");
        if (!code) {
            return interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`<:Warn:1466122055408681228> | Provide me something to evaluate`)] });
        }
        let ok;
        try {
            ok = await eval(code);
            ok = inspect(ok, { depth: 0 });
        } catch (e) { ok = inspect(e, { depth: 0 }); }
        if (ok.length > 2000) ok = ok.slice(0, 2000);
        let em = new EmbedBuilder().setColor(client.color).setDescription(`\`\`\`js\n${ok}\`\`\``);
        return interaction.editReply({ embeds: [em] });
    }
}