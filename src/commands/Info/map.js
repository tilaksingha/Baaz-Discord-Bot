// Phase 7 — map. Nominatim geocode (keyless) + locally-rendered OpenStreetMap
// static image (no API key required; see src/utils/staticMap.js).
// Buttons: zoom in/out, pan ⬅⬆⬇➡, style select, delete. Author-only 5 min.

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, EmbedBuilder, StringSelectMenuBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const { geocode } = require("../../utils/funapi.js");
const { renderStaticMap, STYLE_KEYS, STYLE_LABELS } = require("../../utils/staticMap.js");

const STYLES = STYLE_KEYS;

async function buildMapMessage(client, user, place, state) {
  const rendered = await renderStaticMap({ lat: state.lat, lon: state.lon, zoom: state.zoom, style: state.style });
  const e = new EmbedBuilder().setColor(client.color)
    .setTitle(`Map — ${place}`.slice(0, 256))
    .addFields(
      { name: "Open", value: `[OpenStreetMap](https://www.openstreetmap.org/?mlat=${state.lat}&mlon=${state.lon}&zoom=${state.zoom}) · [Google Maps](https://www.google.com/maps?q=${state.lat},${state.lon})`, inline: false },
      { name: "Zoom", value: `\`${state.zoom}\``, inline: true },
      { name: "Style", value: `\`${STYLE_LABELS[state.style] || state.style}\``, inline: true },
      { name: "Coords", value: `\`${Number(state.lat).toFixed(4)}, ${Number(state.lon).toFixed(4)}\``, inline: true },
    )
    .setFooter({ text: `Requested by ${user.tag}`, iconURL: user.displayAvatarURL() });

  const files = [];
  if (rendered?.buffer) {
    files.push(new AttachmentBuilder(rendered.buffer, { name: rendered.fileName || "map.png" }));
    e.setImage(`attachment://${rendered.fileName || "map.png"}`);
  } else {
    e.setDescription("_Static preview unavailable (map tiles could not be loaded) — use the links above._");
  }
  return { embed: e, files };
}

function navRows() {
  const STEP = 0.02;
  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("map_left").setLabel("⬅").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("map_up").setLabel("⬆").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("map_down").setLabel("⬇").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("map_right").setLabel("➡").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("map_del").setLabel("🗑️").setStyle(ButtonStyle.Danger),
  );
  const zoom = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("map_zin").setLabel("Zoom In").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("map_zout").setLabel("Zoom Out").setStyle(ButtonStyle.Primary),
  );
  const styleRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId("map_style").setPlaceholder("Map style")
      .addOptions(STYLES.map((s) => ({ label: STYLE_LABELS[s] || s, value: s }))),
  );
  return [nav, zoom, styleRow];
}

const STEP = 0.02;

function applyControl(state, customId, values) {
  if (customId === "map_zin") state.zoom = Math.min(18, (state.zoom || 13) + 1);
  else if (customId === "map_zout") state.zoom = Math.max(1, (state.zoom || 13) - 1);
  else if (customId === "map_left") state.lon = Number(state.lon) - STEP;
  else if (customId === "map_right") state.lon = Number(state.lon) + STEP;
  else if (customId === "map_up") state.lat = Number(state.lat) + STEP;
  else if (customId === "map_down") state.lat = Number(state.lat) - STEP;
  else if (customId === "map_style" && STYLES.includes(values?.[0])) state.style = values[0];
}

async function runMap({ client, user, place, reply, edit }) {
  const cross = "<:icons_cross:1466118143301652584>";
  const hit = await geocode(place);
  if (!hit) {
    const fail = new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Couldn't find **${place}** — try a bigger nearby city.`);
    if (reply) await reply({ embeds: [fail] }).catch(() => {});
    else if (edit) await edit({ embeds: [fail] }).catch(() => {});
    return;
  }
  const state = { lat: hit.lat, lon: hit.lon, zoom: 13, style: "map" };
  const rows = navRows();
  const { embed, files } = await buildMapMessage(client, user, hit.name.split(",").slice(0, 2).join(","), state);
  const msg = reply ? await reply({ embeds: [embed], components: rows, files }) : await edit({ embeds: [embed], components: rows, files });

  const collector = msg.createMessageComponentCollector({
    filter: (i) => i.user.id === user.id,
    time: 300000,
  });

  collector.on("collect", async (i) => {
    if (i.customId === "map_del") {
      collector.stop();
      return msg.delete().catch(() => {});
    }
    applyControl(state, i.customId, i.values);
    const next = await buildMapMessage(client, user, hit.name.split(",").slice(0, 2).join(","), state);
    return i.update({ embeds: [next.embed], components: rows, files: next.files }).catch(() => {});
  });
  collector.on("end", () => msg.edit({ components: [] }).catch(() => {}));
}

module.exports = {
  name: "map",
  aliases: ["location", "where"],
  description: "Show an interactive map of any place.",
  category: "Info",
  cooldown: 10,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const place = args.join(" ").slice(0, 200);
      if (!place) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}map Mumbai\``)] });
      }
      const status = await message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${client.emoji.system} | Finding **${place}**…`)] }).catch(() => null);
      if (!status) return;
      await runMap({
        client, user: message.author, place,
        edit: async (payload) => { await status.edit(payload).catch(() => {}); return status; },
      });
    } catch (err) {
      console.error("[MAP]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },

  data: new SlashCommandBuilder()
    .setName("map")
    .setDescription("Show an interactive map of any place.")
    .addStringOption((o) =>
      o.setName("place").setDescription("Place to look up on the map").setRequired(true)
    ),

  slashRun: async (client, interaction) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const place = interaction.options.getString("place").slice(0, 200);
      if (!place) {
        return interaction.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: /map Mumbai`)],
          flags: MessageFlags.Ephemeral,
        });
      }

      await interaction.deferReply();
      await runMap({
        client, user: interaction.user, place,
        edit: async (payload) => {
          const msg = await interaction.editReply({ embeds: payload.embeds, components: payload.components, files: payload.files });
          return msg;
        },
      });
    } catch (err) {
      console.error("[MAP]", err?.message || err);
      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] }).catch(() => {});
      }
      return interaction.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] }, { flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  },
};