// Phase 7 — slap (prefix-only). Needs a target. GIF via nekos.best.

const { actionRun } = require("../../utils/fun.js");
const { nekosAction } = require("../../utils/funapi.js");

module.exports = {
  name: "slap",
  aliases: ["slaps"],
  description: "Slap someone (they probably deserved it).",
  category: "Fun And Games",
  cooldown: 3,
  run: (client, message, args, prefix) => actionRun(client, message, args, {
    fetch: () => nekosAction("slap"),
    selfText: "",
    otherText: "slaps",
    needTarget: true,
    usage: `You can't slap thin air! \`${prefix}slap @someone\``,
  }),
};
