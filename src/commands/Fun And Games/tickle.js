// Phase 7 — tickle (prefix-only). GIF via nekos.best (verified live).

const { actionRun } = require("../../utils/fun.js");
const { nekosAction } = require("../../utils/funapi.js");

module.exports = {
  name: "tickle",
  aliases: ["tickles"],
  description: "Tickle someone (or yourself).",
  category: "Fun And Games",
  cooldown: 3,
  run: (client, message, args) => actionRun(client, message, args, {
    fetch: () => nekosAction("tickle"),
    selfText: "{me} tickles themselves 🤪",
    otherText: "tickles",
    needTarget: false,
  }),
};
