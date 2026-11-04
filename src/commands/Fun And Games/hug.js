// Phase 7 — hug (prefix-only). GIF via nekos.best (verified live).

const { actionRun } = require("../../utils/fun.js");
const { nekosAction } = require("../../utils/funapi.js");

module.exports = {
  name: "hug",
  aliases: ["hugs"],
  description: "Hug someone (or yourself).",
  category: "Fun And Games",
  cooldown: 3,
  run: (client, message, args) => actionRun(client, message, args, {
    fetch: () => nekosAction("hug"),
    selfText: "{me} hugged themselves 🥺",
    otherText: "hugged",
    needTarget: false,
  }),
};
