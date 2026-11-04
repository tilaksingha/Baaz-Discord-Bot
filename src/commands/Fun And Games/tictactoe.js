// Phase 7 — tic-tac-toe vs the computer (prefix-only). Custom Baaz build:
// Olympus/ZyroX only had 1v1 — this plays YOU (❌) vs Baaz (⭕) with three
// difficulties: easy = random, medium = wins + blocks, hard = minimax
// (unbeatable). Pick via `ttt medium` or the difficulty buttons.

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function winnerOf(b) {
  for (const [a, c, d] of LINES) {
    if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  }
  return b.every((c) => c) ? "draw" : null;
}

function randomMove(b) {
  const open = b.map((c, i) => (c ? null : i)).filter((i) => i !== null);
  return open[Math.floor(Math.random() * open.length)];
}

function mediumMove(b) {
  // Win if possible, block the player's win, else random.
  for (const i of b.map((c, x) => (c ? null : x)).filter((x) => x !== null)) {
    const t = [...b]; t[i] = "O";
    if (winnerOf(t) === "O") return i;
  }
  for (const i of b.map((c, x) => (c ? null : x)).filter((x) => x !== null)) {
    const t = [...b]; t[i] = "X";
    if (winnerOf(t) === "X") return i;
  }
  return randomMove(b);
}

function minimax(b, isMax, depth) {
  const w = winnerOf(b);
  if (w === "O") return 10 - depth;
  if (w === "X") return depth - 10;
  if (w === "draw") return 0;
  let best = isMax ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    b[i] = isMax ? "O" : "X";
    const s = minimax(b, !isMax, depth + 1);
    b[i] = null;
    best = isMax ? Math.max(best, s) : Math.min(best, s);
  }
  return best;
}

function hardMove(b) {
  let best = -Infinity, move = randomMove(b);
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    b[i] = "O";
    const s = minimax(b, false, 0);
    b[i] = null;
    if (s > best) { best = s; move = i; }
  }
  return move;
}

const movers = { easy: randomMove, medium: mediumMove, hard: hardMove };

function boardRows(b, over) {
  const rows = [];
  for (let r = 0; r < 3; r++) {
    const row = new ActionRowBuilder();
    for (let c = 0; c < 3; c++) {
      const i = r * 3 + c;
      const v = b[i];
      row.addComponents(new ButtonBuilder()
        .setCustomId(`ttt_${i}`)
        .setLabel(v === "X" ? "❌" : v === "O" ? "⭕" : "⬜")
        .setStyle(v === "X" ? ButtonStyle.Danger : v === "O" ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(!!v || over));
    }
    rows.push(row);
  }
  return rows;
}

async function play(client, message, difficulty, msg) {
  const board = Array(9).fill(null);
  const embed = () => new EmbedBuilder().setColor(client.color)
    .setTitle(`Tic-Tac-Toe — ${difficulty} vs Baaz`)
    .setDescription("You are ❌ — tap a square!")
    .setFooter({ text: `${message.author.username}'s game • 60s per move`, iconURL: message.author.displayAvatarURL() });
  const target = msg || await message.reply({ embeds: [embed()], components: boardRows(board, false) });
  // Always edit the target message: when msg is passed from the difficulty picker,
  // this replaces the picker buttons with the 3×3 game board.
  await target.edit({ embeds: [embed()], components: boardRows(board, false) }).catch(() => {});

  const collector = target.createMessageComponentCollector({
    filter: (i) => i.user.id === message.author.id && i.customId.startsWith("ttt_"),
    time: 60000,
  });
  let moves = 0;
  collector.on("collect", async (i) => {
    const idx = parseInt(i.customId.split("_")[1], 10);
    if (board[idx]) return i.deferUpdate().catch(() => {});
    board[idx] = "X";
    moves++;
    let w = winnerOf(board);
    if (!w) {
      board[movers[difficulty](board)] = "O";
      moves++;
      w = winnerOf(board);
    }
    if (w) {
      collector.stop();
      const text = w === "X" ? `🎉 ${message.author} wins!` : w === "O" ? "🤖 Baaz wins — rematch?" : "🤝 Draw!";
      const done = new EmbedBuilder().setColor(client.color)
        .setTitle(`Tic-Tac-Toe — ${difficulty} vs Baaz`)
        .setDescription(text)
        .setFooter({ text: `${moves} moves`, iconURL: message.author.displayAvatarURL() });
      return i.update({ embeds: [done], components: boardRows(board, true) }).catch(() => {});
    }
    return i.update({ embeds: [embed()], components: boardRows(board, false) }).catch(() => {});
  });
  collector.on("end", (_, reason) => {
    if (reason === "time") {
      target.edit({
        embeds: [new EmbedBuilder().setColor(client.color).setTitle("Tic-Tac-Toe — expired").setDescription("Ran out of time. Run `ttt` for a rematch!")],
        components: boardRows(board, true),
      }).catch(() => {});
    }
  });
}

module.exports = {
  name: "tictactoe",
  aliases: ["ttt", "tic"],
  description: "Play tic-tac-toe vs the computer (easy/medium/hard).",
  category: "Fun And Games",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const want = (args[0] || "").toLowerCase();
      if (movers[want]) return play(client, message, want);
      if (want) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Pick a difficulty: \`${prefix}ttt easy|medium|hard\` (default easy)`)] });
      }
      // No arg → difficulty picker buttons, then play in the same message.
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("dif_easy").setLabel("Easy").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("dif_medium").setLabel("Medium").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("dif_hard").setLabel("Hard").setStyle(ButtonStyle.Danger),
      );
      const msg = await message.reply({
        embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle("Tic-Tac-Toe vs Baaz 🤖")
          .setDescription("Pick your difficulty — you are ❌, Baaz is ⭕.")],
        components: [row],
      });
      const picker = msg.createMessageComponentCollector({
        filter: (i) => i.user.id === message.author.id,
        max: 1, time: 60000,
      });
      picker.on("collect", async (i) => {
        const difficulty = i.customId.split("_")[1];
        await i.deferUpdate().catch(() => {});
        return play(client, message, difficulty, msg);
      });
      picker.on("end", (collected) => {
        if (!collected.size) msg.edit({ components: [] }).catch(() => {});
      });
    } catch (err) {
      console.error("[TICTACTOE]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
