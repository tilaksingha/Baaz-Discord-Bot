// Phase 7 — pat (prefix-only). GIF via nekos.best (verified live).

const { actionRun } = require("../../utils/fun.js");
const { nekosAction } = require("../../utils/funapi.js");

module.exports = {
  name: "pat",
  aliases: ["pats", "headpat"],
  description: "Pat someone (or yourself).",
  category: "Fun And Games",
  cooldown: 3,
  run: (client, message, args) => actionRun(client, message, args, {
    fetch: () => nekosAction("pat"),
    selfText: "{me} pats themselves 🥺",
    otherText: "pats",
    needTarget: false,
  }),
};
