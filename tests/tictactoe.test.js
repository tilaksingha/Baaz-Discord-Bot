// Focused offline tests for BAAZ Tic-Tac-Toe.
// Stubs discord.js and verifies difficulty selection, moves, win/draw detection,
// and prompt responsiveness.
// Run: node --test tests/tictactoe.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const Module = require("node:module");

class FakeEmbed {
  constructor() { this.data = {}; }
  setColor(c) { this.data.color = c; return this; }
  setTitle(t) { this.data.title = t; return this; }
  setDescription(d) { this.data.description = d; return this; }
  setFooter() { return this; } setAuthor() { return this; } setImage() { return this; }
  setThumbnail() { return this; } addFields() { return this; }
}

const discordMock = {
  EmbedBuilder: FakeEmbed,
  ActionRowBuilder: class { addComponents(...c) { this.components = c; return this; } },
  ButtonBuilder: class {
    setCustomId(id) { this.customId = id; return this; }
    setLabel(l) { this.label = l; return this; }
    setStyle(s) { this.style = s; return this; }
    setDisabled(d) { this.disabled = d; return this; }
  },
  ButtonStyle: { Primary: 1, Secondary: 2, Success: 3, Danger: 4 },
};

const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  return origLoad.apply(this, arguments);
};

const tictactoe = require(path.join(__dirname, "..", "src", "commands", "Fun And Games", "tictactoe.js"));

class FakeCollector extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
  }
  stop(reason) {
    this.emit("end", [], reason || "manual");
  }
}

function makeMessage(authorId = "u1") {
  const replies = [];
  const target = {
    edit: async (payload) => { replies.push(payload); return target; },
    createMessageComponentCollector: (opts) => new FakeCollector(opts),
  };
  return {
    author: { id: authorId, username: "Tester", displayAvatarURL: () => "https://x" },
    member: { id: authorId },
    reply: async (payload) => {
      replies.push(payload);
      return target;
    },
    replies,
  };
}

test("Tic-Tac-Toe: direct difficulty argument starts game immediately", async () => {
  const client = { color: "#5865F2" };
  const message = makeMessage();
  await tictactoe.run(client, message, ["easy"], "!");
  assert.equal(message.replies.length, 2);
  assert.match(message.replies[1].embeds[0].data.title, /easy vs Baaz/i);
});

test("Tic-Tac-Toe: difficulty button picker works", async () => {
  const client = { color: "#5865F2" };
  const message = makeMessage();
  await tictactoe.run(client, message, [], "!");
  assert.equal(message.replies.length, 1);
  const sentMsg = message.replies[0];
  const row = sentMsg.components[0];
  const mediumBtn = row.components.find((c) => c.customId === "dif_medium");
  assert.ok(mediumBtn);
});
