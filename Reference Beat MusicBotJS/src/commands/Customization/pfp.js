const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags,
    Routes
} = require("discord.js");
const axios = require("axios");

module.exports = {
    name: "pfp",
    category: "Customization",
    aliases: ["botpfp", "setpfp", "botavatar", "avatar"],
    description: "Customize The Bot's Profile Picture In This Server.",
    usage: "<Image URL | Attachment | Reset>",
    userPerms: ["ManageGuild"],
    premium: true,
    serverPremium: true,
    cooldown: 10,

    async execute(message, args, client, prefix) {
        const firstArg = args[0]?.toLowerCase();
        const isReset = firstArg === "reset";
        const attachment = message.attachments?.first?.();
        const targetUrl = attachment ? attachment.url : args[0];

        if (!isReset && !targetUrl) {
            const headerDisplay = new TextDisplayBuilder()
                .setContent(`# ${client.emoji?.info || "🎨"} Bot Avatar Customization`);

            const usageDisplay = new TextDisplayBuilder()
                .setContent(
                    `- ${client.emoji.wickarrow} **\`${prefix}Pfp <Image URL>\`** \n` +
                    `- ${client.emoji.wickarrow} **\`${prefix}Pfp\` [With Image Attachment]**\n` +
                    `- ${client.emoji.wickarrow} **\`${prefix}Pfp Reset\`**`
                );

            const footerDisplay = new TextDisplayBuilder()
                .setContent(`-# **Requires Server ManageGuild Permission & Server Premium.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(headerDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(usageDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(footerDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        await this._handlePfp(message, client, targetUrl, isReset, false);
    },

    async _handlePfp(context, client, imageUrl, isReset) {
        const guild = context.guild;

        if (isReset) {
            try {
                await client.rest.patch(
                    Routes.guildMember(guild.id, "@me"),
                    { body: { avatar: null } }
                );

                const resetDisplay = new TextDisplayBuilder()
                    .setContent(
                        `### ${client.emoji?.check || "✅"} Avatar Reset\n` +
                        `The Bot's Profile Picture For **${guild.name}** Has Been Reset To Default.`
                    );

                const container = new ContainerBuilder().addTextDisplayComponents(resetDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            } catch (err) {
                const errDisplay = new TextDisplayBuilder()
                    .setContent(`### ${client.emoji?.cross || "❌"} Error\nFailed To Reset Avatar: ${err.message}`);
                const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }
        }

        if (!imageUrl) {
            return this.execute(context, [], client, "/");
        }

        try {
            const res = await axios.get(imageUrl, {
                responseType: "arraybuffer",
                timeout: 10000,
                maxContentLength: 8 * 1024 * 1024 // 8MB max
            });

            const mimeType = res.headers["content-type"] || "image/png";
            if (!mimeType.startsWith("image/")) {
                const errDisplay = new TextDisplayBuilder()
                    .setContent(`### ${client.emoji?.cross || "❌"} Invalid File\nThe Provided URL Or Attachment Is Not A Supported Image.`);
                const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
                return context.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            const base64 = Buffer.from(res.data, "binary").toString("base64");
            const dataUri = `data:${mimeType};base64,${base64}`;

            await client.rest.patch(
                Routes.guildMember(guild.id, "@me"),
                { body: { avatar: dataUri } }
            );

            const successDisplay = new TextDisplayBuilder()
                .setContent(
                    `### ${client.emoji?.check || "✅"} Avatar Updated\n` +
                    `The Bot's Server Avatar For **${guild.name}** Has Been Updated Successfully!`
                );

            const container = new ContainerBuilder().addTextDisplayComponents(successDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        } catch (err) {
            let errorMsg = err.message;
            if (err.response?.data?.message) {
                errorMsg = err.response.data.message;
            }

            const errDisplay = new TextDisplayBuilder()
                .setContent(
                    `### ${client.emoji?.cross || "❌"} Update Failed\n` +
                    `Could Not Update Avatar: \`${errorMsg}\`\n` +
                    `-# Ensure The Image Is Under 8MB And In PNG, JPEG, Or GIF Format.`
                );

            const container = new ContainerBuilder().addTextDisplayComponents(errDisplay);
            return context.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }
    }
};
