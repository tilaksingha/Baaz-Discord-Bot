// Focused offline tests for the Embed Builder send-path fixes (P1).
// discord.js is stubbed; only the channel-resolution / permission logic runs.
// Run: node --test tests/embed.resolve.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

const discordMock = {
  ActionRowBuilder: class { addComponents(...c) { this.components = c; return this; } },
  ButtonBuilder: class { setCustomId(){return this;} setLabel(){return this;} setStyle(){return this;} setEmoji(){return this;} },
  ButtonStyle: { Primary: 1, Secondary: 2, Success: 3, Danger: 4 },
  EmbedBuilder: class {
    constructor() { this.data = {}; }
    setColor(c){this.data.color=c;return this;} setTitle(t){this.data.title=t;return this;}
    setDescription(d){this.data.description=d;return this;} setFooter(){return this;}
    setAuthor(){return this;} setThumbnail(){return this;} setImage(){return this;} addFields(){return this;}
  },
  MessageFlags: { Ephemeral: 1 << 6 },
  StringSelectMenuBuilder: class { setCustomId(){return this;} setPlaceholder(){return this;} addOptions(){return this;} },
  PermissionsBitField: { Flags: { ViewChannel: "ViewChannel", SendMessages: "SendMessages", EmbedLinks: "EmbedLinks" } },
};

const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  return origLoad.apply(this, arguments);
};

const embed = require(path.join(__dirname, "..", "src", "commands", "Info", "embed.js"));
const { resolveTargetChannel } = embed;

function makeChannel({ id, guildId = "g1", name = "general", text = true, dm = false, perms = true }) {
  return {
    id, guildId, name,
    isTextBased: () => text,
    isDMBased: () => dm,
    permissionsFor: () => ({ missing: () => (perms ? [] : ["SendMessages"]) }),
    toString: () => `<#${id}>`,
  };
}

class FakeCollection extends Map {
  find(fn) { for (const v of this.values()) if (fn(v)) return v; return undefined; }
}

function makeGuild({ id = "g1", me = true } = {}) {
  const cache = new FakeCollection();
  return {
    id,
    members: { me: me ? {} : null },
    channels: {
      cache,
      async fetch(cid) {
        const c = cache.get(cid);
        if (!c) throw Object.assign(new Error("Unknown Channel"), { code: 10003 });
        return c;
      },
    },
  };
}

test("EMBED1: resolves a cached <#id> mention with permissions", async () => {
  const guild = makeGuild();
  const ch = makeChannel({ id: "123456789012345678" });
  guild.channels.cache.set(ch.id, ch);
  const res = await resolveTargetChannel(guild, "<#123456789012345678>");
  assert.equal(res.channel, ch);
  assert.equal(res.error, undefined);
});

test("EMBED2: resolves a raw snowflake by fetching when not cached", async () => {
  const guild = makeGuild();
  const ch = makeChannel({ id: "222222222222222222" });
  guild.channels.cache.set(ch.id, ch);
  const res = await resolveTargetChannel(guild, "222222222222222222");
  assert.equal(res.channel, ch);
});

test("EMBED3: unknown target is an error, never a silent fallback", async () => {
  const guild = makeGuild();
  const res = await resolveTargetChannel(guild, "999999999999999999");
  assert.equal(res.channel, undefined);
  assert.match(res.error, /couldn't find/i);
});

test("EMBED4: channel from another guild is rejected", async () => {
  const guild = makeGuild();
  const foreign = makeChannel({ id: "333333333333333333", guildId: "other" });
  guild.channels.cache.set(foreign.id, foreign);
  const res = await resolveTargetChannel(guild, "<#333333333333333333>");
  assert.match(res.error, /another server/i);
});

test("EMBED5: a non-text channel is rejected", async () => {
  const guild = makeGuild();
  const voice = makeChannel({ id: "444444444444444444", text: false });
  guild.channels.cache.set(voice.id, voice);
  const res = await resolveTargetChannel(guild, "<#444444444444444444>");
  assert.match(res.error, /isn't a text channel/i);
});

test("EMBED6: a DM-based channel is rejected", async () => {
  const guild = makeGuild();
  const dm = makeChannel({ id: "555555555555555555", dm: true });
  guild.channels.cache.set(dm.id, dm);
  const res = await resolveTargetChannel(guild, "<#555555555555555555>");
  assert.match(res.error, /server text channel/i);
});

test("EMBED7: missing bot permissions are reported before sending", async () => {
  const guild = makeGuild();
  const ch = makeChannel({ id: "666666666666666666", perms: false });
  guild.channels.cache.set(ch.id, ch);
  const res = await resolveTargetChannel(guild, "<#666666666666666666>");
  assert.match(res.error, /missing/i);
});

test("EMBED8: resolves a channel by name", async () => {
  const guild = makeGuild();
  const ch = makeChannel({ id: "777777777777777777", name: "announcements" });
  guild.channels.cache.set(ch.id, ch);
  const res = await resolveTargetChannel(guild, "#announcements");
  assert.equal(res.channel, ch);
});

test("EMBED9: empty input is rejected", async () => {
  const guild = makeGuild();
  const res = await resolveTargetChannel(guild, "   ");
  assert.match(res.error, /no channel provided/i);
});
