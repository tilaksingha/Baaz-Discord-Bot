// Phase 7 — cuddle (prefix-only). GIF via nekos.best (verified live).

const { actionRun } = require("../../utils/fun.js");
const { nekosAction } = require("../../utils/funapi.js");

module.exports = {
  name: "cuddle",
  aliases: ["cuddles"],
  description: "Cuddle someone (or yourself).",
  category: "Fun And Games",
  cooldown: 3,
  run: (client, message, args) => actionRun(client, message, args, {
    fetch: () => nekosAction("cuddle"),
    selfText: "{me} cuddles themselves 🥺",
    otherText: "cuddles",
    needTarget: false,
  }),
};
