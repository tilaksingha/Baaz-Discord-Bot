const {
    ActionRowBuilder,
    StringSelectMenuBuilder,
    MessageFlags,
    ContainerBuilder,
    TextDisplayBuilder
} = require('discord.js');

const emoji = require("../../emojis");
const presets = require("../../utils/FilterPresets");

module.exports = {
    name: "filter",
    category: "Filters",
    aliases: ["eq", "filters"],
    cooldown: 3,
    description: "Sets The Bot's Sound Filter.",
    args: false,
    usage: "",
    userPerms: [],
    player: true,
    inVoiceChannel: true,
    sameVoiceChannel: true,

    async execute(message, args, client, prefix) {
        const player = client.manager.players.get(message.guild.id);

        if (!player || !player.queue?.current) {
            const warnDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.warn} There Is No Song Currently Playing.**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(warnDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const row4 = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId("disable_h")
                .setPlaceholder("Select A Filter To Apply")
                .addOptions([
                    { label: "Reset Filters", value: "clear", emoji: client.emoji.warn },
                    { label: "8D Audio", value: "8d_but", emoji: client.emoji.check },
                    { label: "BassBoost", value: "bass_but", emoji: client.emoji.check },
                    { label: "Deep Bass", value: "deepbass_but", emoji: client.emoji.check },
                    { label: "Super Bass", value: "superbass_but", emoji: client.emoji.check },
                    { label: "Treble Boost", value: "treble_but", emoji: client.emoji.check },
                    { label: "NightCore", value: "night_but", emoji: client.emoji.check },
                    { label: "Daycore", value: "daycore_but", emoji: client.emoji.check },
                    { label: "Slowed + Reverb", value: "slowed_but", emoji: client.emoji.check },
                    { label: "Vaporwave", value: "vapo_but", emoji: client.emoji.check },
                    { label: "Chipmunk", value: "chipmunk_but", emoji: client.emoji.check },
                    { label: "Karaoke", value: "karaoke_but", emoji: client.emoji.check },
                    { label: "Soft", value: "soft_but", emoji: client.emoji.check },
                    { label: "Warm", value: "warm_but", emoji: client.emoji.check },
                    { label: "Metal", value: "metal_but", emoji: client.emoji.check },
                    { label: "Rock", value: "rock_but", emoji: client.emoji.check },
                    { label: "Pop", value: "pop_but", emoji: client.emoji.check },
                    { label: "Electronic", value: "electronic_but", emoji: client.emoji.check },
                    { label: "Classical", value: "classical_but", emoji: client.emoji.check },
                    { label: "Gaming", value: "gaming_but", emoji: client.emoji.check },
                    { label: "China", value: "china_but", emoji: client.emoji.check },
                    { label: "Vibrato", value: "vibrato_but", emoji: client.emoji.check },
                ]),
        );

        const currentFilter = player.currentFilter || "None";

        const statusDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.info} Current Filter** \`:\` \`${currentFilter}\``);

        const statusContainer = new ContainerBuilder()
            .addTextDisplayComponents(statusDisplay);

        const eq = await message.channel.send({
            components: [statusContainer, row4],
            flags: MessageFlags.IsComponentsV2
        });

        const collector = eq.createMessageComponentCollector({
            filter: (i) => {
                if (message.author.id === i.user.id) return true;
                else {
                    const errorDisplay = new TextDisplayBuilder()
                        .setContent(`**${client.emoji.warn} That's Not Your Session Run. Use \`${prefix}Filter\` To Create Your Own.**`);

                    const errorContainer = new ContainerBuilder()
                        .addTextDisplayComponents(errorDisplay);

                    i.reply({
                        components: [errorContainer],
                        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                    });
                    return false;
                }
            },
            time: 100000,
            idle: 30000,
        });

        collector.on("collect", async (i) => {
            if (!i.isStringSelectMenu()) return;

            const value = i.values[0];

            let filterName = i.component.options.find(o => o.value === value)?.label || "Unknown Filter";

            switch (value) {
                case "clear":
                    await player.shoukaku?.clearFilters?.();
                    filterName = "None";
                    break;
                case "8d_but":
                    await player.shoukaku?.setFilters({ rotation: { rotationHz: 0.2 } });
                    break;
                case "bass_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.bassboost });
                    break;
                case "deepbass_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.deepbass });
                    break;
                case "superbass_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.superbass });
                    break;
                case "treble_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.treble });
                    break;
                case "night_but":
                    await player.shoukaku?.setFilters({ timescale: { speed: 1.15, pitch: 1.2, rate: 1.0 } });
                    break;
                case "daycore_but":
                    await player.shoukaku?.setFilters({ timescale: { speed: 0.85, pitch: 0.85, rate: 1.0 } });
                    break;
                case "slowed_but":
                    await player.shoukaku?.setFilters({ timescale: { speed: 0.88, pitch: 0.9 }, reverb: { roomSize: 0.7, damping: 0.5, wet: 0.33, dry: 0.4 } });
                    break;
                case "vapo_but":
                    await player.shoukaku?.setFilters({ timescale: { speed: 0.8, pitch: 0.8 }, tremolo: { depth: 0.3, frequency: 10 } });
                    break;
                case "chipmunk_but":
                    await player.shoukaku?.setFilters({ timescale: { speed: 1.3, pitch: 1.3, rate: 1.0 } });
                    break;
                case "karaoke_but":
                    await player.shoukaku?.setFilters({ karaoke: { level: 1.0, monoLevel: 1.0, filterBand: 220.0, filterWidth: 100.0 } });
                    break;
                case "soft_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.soft });
                    break;
                case "warm_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.warm });
                    break;
                case "metal_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.metal });
                    break;
                case "rock_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.rock });
                    break;
                case "pop_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.pop });
                    break;
                case "electronic_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.electronic });
                    break;
                case "classical_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.classical });
                    break;
                case "gaming_but":
                    await player.shoukaku?.setFilters({ equalizer: presets.gaming });
                    break;
                case "china_but":
                    await player.shoukaku?.setFilters({ timescale: { speed: 0.75, pitch: 1.25, rate: 1.25 } });
                    break;
                case "vibrato_but":
                    await player.shoukaku?.setFilters({ vibrato: { frequency: 4.0, depth: 0.75 }, });
                    break;
            }

            player.currentFilter = filterName;

            const updatedDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.info} Current Filter \`:\`** \`${filterName}\``);

            const updatedContainer = new ContainerBuilder()
                .addTextDisplayComponents(updatedDisplay);

            await eq.edit({
                components: [updatedContainer, row4],
                flags: MessageFlags.IsComponentsV2
            });
            await i.deferUpdate();
        });

        collector.on("end", async () => {
            if (!eq.deleted) {
                await eq.delete().catch(() => { });
            }
        });
    },
};
