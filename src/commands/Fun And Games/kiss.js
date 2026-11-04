// Phase 7 — kiss (prefix-only). GIF via nekos.best (verified live).

const { actionRun } = require("../../utils/fun.js");
const { nekosAction } = require("../../utils/funapi.js");

module.exports = {
  name: "kiss",
  aliases: ["kisses"],
  description: "Kiss someone (or blow one to the wind).",
  category: "Fun And Games",
  cooldown: 3,
  run: (client, message, args) => actionRun(client, message, args, {
    fetch: () => nekosAction("kiss"),
    selfText: "{me} kissed someone in their dreams 💀",
    otherText: "kissed",
    needTarget: false,
  }),
};
